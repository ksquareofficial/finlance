/**
 * analyticsRoutes.js - FinLance Network Analytics & Fraud Intelligence
 */

const express = require('express');
const router = express.Router();
const { getDB } = require('../db');
const { computeRiskScore } = require('../fraud');
const { BILLING_BASELINES } = require('../config/baselines');
const { verifyToken, requireAdmin, requireRole } = require('../utils/authMiddleware');

router.use(verifyToken);

router.get('/replay', requireRole(['verifier', 'dual']), async (req, res) => {
    const { replayScenario } = require('../replay');
    res.json(await replayScenario());
});

router.get('/customer-activity', requireRole(['verifier', 'dual']), async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const db = getDB();
    if (!req.user.isMasterAdmin) {
        const reviewer = await db.collection('users').findOne({ username: req.user.username });
        if (!reviewer?.adminVerified || !['verifier', 'dual'].includes(reviewer.role)) {
            return res.status(403).json({ error: 'An approved auditor account is required.' });
        }
    }
    const customers = await db.collection('users').find({ role: 'customer' }).toArray();
    const accounts = await Promise.all(customers.map(async ({ username, fullName, accountId, demo }) => {
        const rows = accountId ? await db.collection('transactions').find({ $or: [{ fromAccount: accountId }, { toAccount: accountId }] })
            .sort({ timestamp: -1 }).limit(30).toArray() : [];
        const transactions = rows.reverse().map(({ txId, timestamp, amount, riskScore, riskReasons, fromAccount, toAccount }) =>
            ({ txId, timestamp, amount, fromAccount, toAccount, score: riskScore ?? null, reasons: riskReasons || [] }));
        return { username, fullName, accountId, demo, transactions };
    }));
    res.json({ accounts });
});

// GET /api/analytics/provider-risk (Master Admin Only)
router.get('/provider-risk', requireAdmin, async (req, res) => {
    try {
        const db = getDB();
        const [allRecords, verifiedActions] = await Promise.all([
            db.collection('transactions').find({}).toArray(),
            db.collection('actions').find({ actionType: 'verified' }).limit(500).toArray(),
        ]);
        const preloaded = { allRecords, verifiedActions };

        // Group by issuerUsername
        const issuers = {};
        for (const record of allRecords) {
            const issuer = record.issuerUsername || 'unknown';
            if (!issuers[issuer]) {
                issuers[issuer] = {
                    username: issuer,
                    institution: record.issuerProfile?.institution || record.issuerProfile?.fullName || '',
                    records: [],
                };
            }
            issuers[issuer].records.push(record);
        }

        // Score each issuer's records and aggregate
        const profiles = [];
        for (const [username, data] of Object.entries(issuers)) {
            const scoreResults = await Promise.all(
                data.records.map(r => computeRiskScore(r, db, preloaded))
            );

            const scores = scoreResults.map(r => r.score);
            const avgScore = scores.length
                ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
                : 100;

            const allFlags = scoreResults.flatMap(r => r.flags);
            const criticalCount = allFlags.filter(f => f.severity === 'critical').length;
            const highCount = allFlags.filter(f => f.severity === 'high').length;
            const mediumCount = allFlags.filter(f => f.severity === 'medium').length;

            const anomalousRecords = scoreResults.filter(r =>
                r.flags.some(f => f.severity === 'critical' || f.severity === 'high')
            ).length;
            const anomalyRate = data.records.length
                ? Math.round((anomalousRecords / data.records.length) * 100)
                : 0;

            const flagTypeCounts = {};
            for (const flag of allFlags) {
                flagTypeCounts[flag.type] = (flagTypeCounts[flag.type] || 0) + 1;
            }
            const topFlags = Object.entries(flagTypeCounts)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([type, count]) => ({ type, count }));

            const trustGrade = avgScore >= 90 ? 'A' : avgScore >= 75 ? 'B' : avgScore >= 55 ? 'C' : 'D';

            profiles.push({
                username,
                institution: data.institution,
                totalRecords: data.records.length,
                avgScore,
                trustGrade,
                anomalyRate,
                criticalCount,
                highCount,
                mediumCount,
                topFlags,
            });
        }

        profiles.sort((a, b) => a.avgScore - b.avgScore);
        res.json({ providers: profiles, generatedAt: new Date().toISOString() });
    } catch (err) {
        console.error('[Analytics] provider-risk error:', err);
        res.status(500).json({ error: 'Analytics computation failed.' });
    }
});

// GET /api/analytics/fraud-rings (Verifiers, Dual, and Admin)
router.get('/fraud-rings', requireRole(['verifier', 'dual']), async (req, res) => {
    try {
        const db = getDB();
        const allRecords = await db.collection('transactions').find({}).sort({}).limit(5000).toArray();

        // Group by source account
        const byAccount = {};
        for (const r of allRecords) {
            const key = r.fromAccount || '__unknown__';
            if (!byAccount[key]) byAccount[key] = [];
            byAccount[key].push(r);
        }

        const flaggedClusters = [];

        for (const [accountId, records] of Object.entries(byAccount)) {
            if (records.length < 2) continue;

            const flags = [];
            const byDate = {};
            for (const r of records) {
                const dateKey = (r.timestamp || r.createdAt || '').toString().split('T')[0];
                if (!dateKey) continue;
                if (!byDate[dateKey]) byDate[dateKey] = [];
                byDate[dateKey].push(r);
            }

            for (const [date, dayRecords] of Object.entries(byDate)) {
                if (dayRecords.length < 2) continue;

                // Signal 1: High-velocity burst on same day
                if (dayRecords.length >= 4) {
                    flags.push({
                        severity: 'critical',
                        type: 'VELOCITY_BURST',
                        date,
                        message: `${dayRecords.length} transactions initiated by ${accountId} on ${date}. Potential smurfing or automated drain.`,
                    });
                }

                // Signal 2: High-value daily cluster
                const dayTotal = dayRecords.reduce((sum, r) => sum + (parseFloat(r.amount) || BILLING_BASELINES[r.channel]?.avg || 0), 0);
                if (dayTotal >= 100000 && dayRecords.length >= 2) {
                    flags.push({
                        severity: 'high',
                        type: 'HIGH_VALUE_CLUSTER',
                        date,
                        message: `Total outflow on ${date}: Rs. ${dayTotal.toLocaleString('en-IN')} across ${dayRecords.length} transfers.`,
                    });
                }
            }

            // Signal 3: Multi-device or multi-gateway fan-out
            const devices = [...new Set(records.map(r => r.deviceId).filter(Boolean))];
            if (devices.length >= 3) {
                flags.push({
                    severity: 'critical',
                    type: 'MULTI_DEVICE_RING',
                    date: null,
                    message: `Account ${accountId} transacted across ${devices.length} distinct devices (${devices.join(', ')}).`,
                });
            }

            if (flags.length > 0) {
                const criticalCount = flags.filter(f => f.severity === 'critical').length;
                const riskLevel = criticalCount >= 2 ? 'CRITICAL' : criticalCount >= 1 ? 'HIGH' : 'MEDIUM';
                flaggedClusters.push({
                    accountId,
                    totalRecords: records.length,
                    devices,
                    flags,
                    riskLevel,
                    records: records.map(r => ({
                        txId: r.txId,
                        channel: r.channel,
                        toAccount: r.toAccount,
                        amount: r.amount,
                        deviceId: r.deviceId,
                        timestamp: r.timestamp,
                        issuerUsername: r.issuerUsername,
                    })),
                });
            }
        }

        const severityOrder = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
        flaggedClusters.sort((a, b) => severityOrder[a.riskLevel] - severityOrder[b.riskLevel]);

        res.json({ clusters: flaggedClusters, scanned: Object.keys(byAccount).length, generatedAt: new Date().toISOString() });
    } catch (err) {
        console.error('[Analytics] fraud-rings error:', err);
        res.status(500).json({ error: 'Fraud ring analysis failed.' });
    }
});

// GET /api/analytics/express-approval (Verifiers, Dual, and Admin)
router.get('/express-approval', requireRole(['verifier', 'dual']), async (req, res) => {
    try {
        const db = getDB();
        const [allRecords, verifiedActions] = await Promise.all([
            db.collection('transactions').find({}).sort({ createdAt: -1 }).limit(5000).toArray(),
            db.collection('actions').find({ actionType: 'verified' }).limit(500).toArray(),
        ]);
        const preloaded = { allRecords, verifiedActions };

        const approved = [];

        for (const record of allRecords) {
            if (record.approvalStatus === 'rejected' || record.approvalStatus === 'flagged') continue;

            const { score, flags } = await computeRiskScore(record, db, preloaded);
            if (score < 95) continue;

            const amount = parseFloat(record.amount);
            const baseline = BILLING_BASELINES[record.channel]?.avg;
            let billingRatio = null;
            if (baseline && !isNaN(amount) && amount > 0) {
                billingRatio = parseFloat((amount / baseline).toFixed(2));
                if (billingRatio > 1.5) continue;
            }

            const approvalTier = score === 100 ? 'PLATINUM' : score >= 97 ? 'GOLD' : 'FAST';
            const reasons = [];
            if (flags.length === 0) {
                reasons.push('No fraud signals detected. Clean behavioral and graph profile.');
            } else {
                reasons.push(`Only low-severity signal${flags.length > 1 ? 's' : ''} detected. No critical flags.`);
            }
            if (billingRatio !== null) {
                reasons.push(`Amount of Rs. ${amount.toLocaleString('en-IN')} is ${billingRatio}x the typical ${record.channel} baseline.`);
            } else {
                reasons.push('Within expected behavioral range. Qualifies by integrity score.');
            }
            if (record.issuerProfile?.institution) {
                reasons.push(`Submitted by registered institution: ${record.issuerProfile.institution}.`);
            }

            approved.push({
                _id: record._id,
                txId: record.txId,
                fromAccount: record.fromAccount,
                toAccount: record.toAccount,
                channel: record.channel,
                amount: record.amount,
                timestamp: record.timestamp,
                issuerUsername: record.issuerUsername,
                issuerInstitution: record.issuerProfile?.institution || record.issuerProfile?.fullName || record.issuerUsername,
                dataHash: record.txHash || record.dataHash || record.fileHash,
                integrityScore: score,
                approvalTier,
                billingRatio,
                fastTrackReason: reasons,
                flagCount: flags.length,
                createdAt: record.createdAt,
            });
        }

        const tierOrder = { PLATINUM: 0, GOLD: 1, FAST: 2 };
        approved.sort((a, b) =>
            tierOrder[a.approvalTier] - tierOrder[b.approvalTier] || b.integrityScore - a.integrityScore
        );

        res.json({
            approved,
            total: approved.length,
            breakdown: {
                platinum: approved.filter(r => r.approvalTier === 'PLATINUM').length,
                gold: approved.filter(r => r.approvalTier === 'GOLD').length,
                fast: approved.filter(r => r.approvalTier === 'FAST').length,
            },
            generatedAt: new Date().toISOString(),
        });
    } catch (err) {
        console.error('[Analytics] express-approval error:', err);
        res.status(500).json({ error: 'Express approval computation failed.' });
    }
});

// GET /api/analytics/graph (Verifiers, Dual, and Admin)
router.get('/graph', requireRole(['verifier', 'dual']), async (req, res) => {
    try {
        const db = getDB();
        const allRecords = await db.collection('transactions').find({}).sort({ createdAt: -1 }).limit(300).toArray();
        const nodeMap = new Map();
        const edges = [];

        for (const tx of allRecords) {
            if (tx.fromAccount && !nodeMap.has(tx.fromAccount)) {
                nodeMap.set(tx.fromAccount, { id: tx.fromAccount, label: tx.fromAccount, type: 'account', flagged: false });
            }
            if (tx.toAccount && !nodeMap.has(tx.toAccount)) {
                const isMerch = tx.channel === 'MERCHANT' || String(tx.toAccount).startsWith('MERCH');
                nodeMap.set(tx.toAccount, { id: tx.toAccount, label: tx.toAccount, type: isMerch ? 'merchant' : 'account', flagged: false });
            }
            if (tx.fromAccount && tx.toAccount) {
                const isRisky = (tx.riskScore !== undefined && tx.riskScore < 90) || tx.approvalStatus === 'rejected' || tx.approvalStatus === 'flagged';
                if (isRisky) {
                    nodeMap.get(tx.fromAccount).flagged = true;
                    nodeMap.get(tx.toAccount).flagged = true;
                }
                edges.push({
                    id: tx.txId || String(tx._id),
                    timestamp: tx.timestamp || tx.createdAt,
                    source: tx.fromAccount,
                    target: tx.toAccount,
                    amount: tx.amount,
                    channel: tx.channel,
                    riskScore: tx.riskScore ?? 100,
                    risky: isRisky,
                });
            }
        }

        res.json({ nodes: [...nodeMap.values()], edges, generatedAt: new Date().toISOString() });
    } catch (err) {
        console.error('[Analytics] graph error:', err);
        res.status(500).json({ error: 'Graph generation failed.' });
    }
});

module.exports = router;
