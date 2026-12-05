process.on('unhandledRejection', (reason) => {
    const msg = String(reason?.message || reason);
    if (msg.includes('querySrv') || msg.includes('ECONNREFUSED') || msg.includes('ENOTFOUND') || msg.includes('mongodb')) {
        console.warn('[GUARD] Suppressed background error:', msg.split('\n')[0]);
        return;
    }
    console.error('[UNHANDLED REJECTION]', reason);
});
process.on('uncaughtException', (err) => {
    const msg = String(err?.message || err);
    if (msg.includes('querySrv') || msg.includes('ECONNREFUSED') || msg.includes('ENOTFOUND') || msg.includes('mongodb')) {
        console.warn('[GUARD] Suppressed background crash:', msg.split('\n')[0]);
        return;
    }
    console.error('[UNCAUGHT EXCEPTION] (Process Kept Alive):', err);
});

require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const cors = require('cors');
const multer = require('multer');
const sharp = require('sharp');
const bcrypt = require('bcryptjs');
const { seedSampleParticipants } = require('./sampleParticipants');

const { connectToDB, getDB } = require('./db');
const { computeRiskScore } = require('./fraud');
const { verifyToken, requireRole } = require('./utils/authMiddleware');

const userRoutes      = require('./routes/userRoutes');
const adminRoutes     = require('./routes/adminRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const verifierRoutes  = require('./routes/verifierRoutes');

const app = express();
const PORT = process.env.PORT || 3005;
const upload = multer({ storage: multer.memoryStorage() });
const uploadMany = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'FinLance 1.0' }));

async function logAction(username, actionType, status, details) {
    try {
        const db = getDB();
        await db.collection('actions').insertOne({
            username: username || 'guest',
            actionType,
            status,
            details,
            timestamp: new Date(),
        });
    } catch (e) {
        console.error('Action logging failed:', e.message);
    }
}

app.use(async (req, res, next) => {
    try {
        await connectToDB();
        next();
    } catch (error) {
        console.error('DB Connection Error:', error);
        res.status(500).json({ error: 'Database service unavailable' });
    }
});

app.use(verifyToken);

app.use('/api/users',     userRoutes);
app.use('/api/admin',     adminRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/verifier',  verifierRoutes);

const verificationStore = {};
const checkVerificationLimit = async (req, res, next) => {
    if (req.user && req.user.username && req.user.username !== 'guest') return next();
    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    const today = new Date().toISOString().split('T')[0];
    const key = `${ip}_${today}`;
    if (!verificationStore[key]) verificationStore[key] = 0;
    if (verificationStore[key] >= 10) {
        return res.status(429).json({ error: 'Daily guest verification limit reached. Please log in for unlimited checks.' });
    }
    verificationStore[key]++;
    next();
};

function createStableHash(data) {
    const sortObject = (obj) => {
        if (typeof obj !== 'object' || obj === null) return obj;
        return Object.keys(obj).sort().reduce((acc, key) => {
            acc[key] = sortObject(obj[key]);
            return acc;
        }, {});
    };
    return crypto.createHash('sha256').update(JSON.stringify(sortObject(data))).digest('hex');
}

async function hashFileBuffer(buffer, mimetype) {
    if (mimetype === 'image/jpeg' || mimetype === 'image/png' || mimetype === 'image/webp') {
        const normalized = await sharp(buffer)
            .rotate()
            .resize({ width: 1200, withoutEnlargement: true })
            .grayscale()
            .normalise()
            .withMetadata(false)
            .png({ compressionLevel: 0 })
            .toBuffer();
        return crypto.createHash('sha256').update(normalized).digest('hex');
    }
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function updateAccountProfile(tx, db) {
    if (!tx.fromAccount) return;
    const existing = await db.collection('account_profiles').findOne({ accountId: tx.fromAccount });
    const amount = parseFloat(tx.amount) || 0;
    const prevCount = existing?.txCount || 0;
    const prevAvg = existing?.avgAmount || amount;
    const txCount = prevCount + 1;
    const avgAmount = prevCount === 0 ? amount : Math.round(((prevAvg * prevCount) + amount) / txCount);
    const knownDevices = new Set(existing?.knownDevices || []);
    const knownIps = new Set(existing?.knownIps || []);
    if (tx.deviceId) knownDevices.add(tx.deviceId);
    if (tx.ipAddress) knownIps.add(tx.ipAddress);

    await db.collection('account_profiles').updateOne(
        { accountId: tx.fromAccount },
        {
            $set: {
                accountId: tx.fromAccount,
                avgAmount,
                txCount,
                knownDevices: [...knownDevices],
                knownIps: [...knownIps],
                trustOffset: existing?.trustOffset || 0,
                updatedAt: new Date().toISOString(),
            },
        },
        { upsert: true }
    );
}

async function ingestSingleTransaction(txPayload, username, db) {
    const txId = txPayload.txId || `TXN-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    const normalized = {
        ...txPayload,
        txId,
        amount: parseFloat(txPayload.amount) || 0,
        channel: txPayload.channel || 'UPI',
        timestamp: txPayload.timestamp || new Date().toISOString(),
    };
    const txHash = createStableHash(normalized);
    const existing = await db.collection('transactions').findOne({ txId });
    if (existing) return { duplicate: true, txId, txHash };

    const issuer = await db.collection('users').findOne({ username });
    const issuerProfile = issuer
        ? { fullName: issuer.fullName, role: issuer.role, type: issuer.type, institution: issuer.institution || '' }
        : null;

    const fraud = await computeRiskScore({ ...normalized, txHash, issuerUsername: username }, db);
    const doc = {
        ...normalized,
        txHash,
        dataHash: txHash,
        mode: 'transaction',
        riskScore: fraud.score,
        riskReasons: fraud.flags.map(flag => flag.message),
        grade: fraud.grade,
        route: fraud.route,
        approvalStatus: fraud.route === 'INVESTIGATOR_QUEUE' ? 'pending' : 'accepted',
        issuerUsername: username,
        issuerProfile,
        createdAt: new Date().toISOString(),
    };

    await db.collection('transactions').insertOne(doc);
    await updateAccountProfile(doc, db);
    return { duplicate: false, transaction: doc, fraud };
}

// Ingest single transaction
app.post('/api/transactions/ingest', requireRole(['issuer', 'dual']), async (req, res) => {
    try {
        const username = req.user.username;
        const txData = req.body.transaction || req.body.recordData || req.body;
        if (!txData || !txData.fromAccount || !txData.toAccount) {
            return res.status(400).json({ error: 'fromAccount and toAccount are required.' });
        }
        const db = getDB();
        const result = await ingestSingleTransaction(txData, username, db);
        if (result.duplicate) {
            return res.status(409).json({ error: `Transaction ${result.txId} is already registered.`, txId: result.txId, dataHash: result.txHash });
        }
        await logAction(username, 'tx_ingested', 'success', { txId: result.transaction.txId, txHash: result.transaction.txHash, score: result.fraud.score });
        res.status(201).json({
            message: 'Transaction ingested and scored.',
            txId: result.transaction.txId,
            dataHash: result.transaction.txHash,
            transaction: result.transaction,
            fraud: result.fraud,
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Bulk transaction ingestion
app.post('/api/transactions/bulk', requireRole(['issuer', 'dual']), async (req, res) => {
    try {
        const { records } = req.body;
        if (!Array.isArray(records)) return res.status(400).json({ error: 'Array of transactions expected.' });
        const db = getDB();
        const username = req.user.username;
        const results = [];
        for (const r of records) {
            const out = await ingestSingleTransaction(r, username, db);
            if (out.duplicate) results.push({ txId: out.txId, dataHash: out.txHash, status: 'exists' });
            else results.push({ ...out.transaction, status: 'created', fraud: out.fraud });
        }
        await logAction(username, 'bulk_ingested', 'success', { count: results.length });
        res.json({ message: 'Bulk transaction processing completed.', results });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Register Mint Invoice linked to a txId
app.post('/api/create-record-file', requireRole(['issuer', 'dual']), upload.single('file'), async (req, res) => {
    try {
        const username = req.user.username;
        if (!req.file || !req.body.recordData) return res.status(400).json({ error: 'Invoice file and metadata are required.' });
        const parsedData = JSON.parse(req.body.recordData);
        const fileHash = await hashFileBuffer(req.file.buffer, req.file.mimetype);
        const db = getDB();

        const existing = await db.collection('invoices').findOne({ fileHash });
        if (existing) {
            await logAction(username, 'mint_invoice_issued', 'failed', { fileHash, reason: 'duplicate' });
            return res.status(409).json({ error: 'Identical invoice file is already registered.', dataHash: fileHash });
        }

        const issuer = await db.collection('users').findOne({ username });
        const issuerProfile = issuer
            ? { fullName: issuer.fullName, role: issuer.role, type: issuer.type, institution: issuer.institution || '' }
            : null;

        await db.collection('invoices').insertOne({
            ...parsedData,
            fileHash,
            mode: 'mint',
            issuerUsername: username,
            issuerProfile,
            createdAt: new Date().toISOString(),
        });

        await logAction(username, 'mint_invoice_issued', 'success', { fileHash, txId: parsedData.txId });
        res.status(201).json({ message: 'Mint invoice registered successfully.', dataHash: fileHash });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Lookup transaction by txId or txHash
app.post('/api/verify-record', checkVerificationLimit, async (req, res) => {
    try {
        const username = req.user?.username || 'guest';
        const { dataHash, txId } = req.body;
        const queryVal = (txId || dataHash || '').trim();
        if (!queryVal) return res.status(400).json({ error: 'Transaction ID or hash is required.' });

        const db = getDB();
        const found = (await db.collection('transactions').findOne({ txId: queryVal }))
            || (await db.collection('transactions').findOne({ txHash: queryVal }))
            || (await db.collection('transactions').findOne({ dataHash: queryVal }));

        if (!found) {
            await logAction(username, 'verified', 'failed', { queryVal });
            return res.status(404).json({ verified: false, error: 'Transaction not found on network.' });
        }

        const { _id, ...details } = found;
        await logAction(username, 'verified', 'success', { txId: found.txId, txHash: found.txHash });
        const fraud = await computeRiskScore(found, db);
        res.json({ verified: true, record: details, mode: 'transaction', fraud });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Mint Invoice Verification (Stage 1 file hash + Stage 2 txId cross-check)
app.post('/api/verify-file', checkVerificationLimit, upload.single('file'), async (req, res) => {
    try {
        const username = req.user?.username || 'guest';
        if (!req.file) return res.status(400).json({ error: 'Invoice file upload is required.' });

        const fileHash = await hashFileBuffer(req.file.buffer, req.file.mimetype);
        const db = getDB();
        const found = await db.collection('invoices').findOne({ fileHash });
        if (!found) {
            return res.status(404).json({ verified: false, error: 'Invoice was altered or not registered on network.' });
        }

        const linkedTx = found.txId ? await db.collection('transactions').findOne({ txId: found.txId }) : null;
        const fraud = linkedTx ? await computeRiskScore(linkedTx, db) : { score: 85, grade: 'B', flags: [] };
        if (linkedTx && found.amount && parseFloat(found.amount) !== parseFloat(linkedTx.amount)) {
            fraud.flags.unshift({
                type: 'INVOICE_AMOUNT_MISMATCH',
                severity: 'critical',
                message: `Invoice amount Rs. ${found.amount} differs from recorded transaction ${linkedTx.txId} (Rs. ${linkedTx.amount}).`,
            });
            fraud.score = Math.max(0, fraud.score - 35);
            fraud.grade = fraud.score >= 90 ? 'A' : fraud.score >= 75 ? 'B' : fraud.score >= 55 ? 'C' : 'D';
        }

        await logAction(username, 'verified', 'success', { fileHash, mode: 'mint', txId: found.txId });
        const { _id, ...details } = found;
        res.json({ verified: true, record: details, linkedTransaction: linkedTx, fraud });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/bulk-verify-mint', checkVerificationLimit, uploadMany.array('files', 20), async (req, res) => {
    try {
        if (!req.files || req.files.length === 0) return res.status(400).json({ error: 'No files provided for bulk verification.' });
        const db = getDB();
        const results = [];
        for (const f of req.files) {
            const fileHash = await hashFileBuffer(f.buffer, f.mimetype);
            const found = await db.collection('invoices').findOne({ fileHash });
            if (found) {
                const { _id, ...details } = found;
                results.push({ filename: f.originalname, verified: true, record: details });
            } else {
                results.push({ filename: f.originalname, verified: false });
            }
        }
        res.json({ results });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Live Attack & Traffic Simulator for Demo
app.post('/api/demo/simulate', requireRole(['issuer', 'dual']), async (req, res) => {
    try {
        const { scenario = 'ato_mule_ring' } = req.body;
        const username = req.user.username;
        const db = getDB();
        const now = Date.now();
        const batch = [];

        if (scenario === 'normal') {
            batch.push(
                { fromAccount: 'ACC-1001', toAccount: 'MERCH-RETAIL-01', amount: 1450, channel: 'UPI', deviceId: 'DEV-HOME-1', ipAddress: '10.0.0.12', timestamp: new Date(now).toISOString() },
                { fromAccount: 'ACC-1002', toAccount: 'MERCH-FOOD-04', amount: 680, channel: 'WALLET', deviceId: 'DEV-HOME-2', ipAddress: '10.0.0.18', timestamp: new Date(now + 1000).toISOString() }
            );
        } else if (scenario === 'circular_loop') {
            batch.push(
                { fromAccount: 'ACC-LOOP-A', toAccount: 'ACC-LOOP-B', amount: 48000, channel: 'IMPS', deviceId: 'DEV-RING-9', ipAddress: '192.168.9.9', timestamp: new Date(now - 600000).toISOString() },
                { fromAccount: 'ACC-LOOP-B', toAccount: 'ACC-LOOP-C', amount: 47500, channel: 'IMPS', deviceId: 'DEV-RING-9', ipAddress: '192.168.9.9', timestamp: new Date(now - 300000).toISOString() },
                { fromAccount: 'ACC-LOOP-C', toAccount: 'ACC-LOOP-A', amount: 47000, channel: 'IMPS', deviceId: 'DEV-RING-9', ipAddress: '192.168.9.9', timestamp: new Date(now).toISOString() }
            );
        } else {
            // Default: ato_mule_ring
            batch.push(
                { fromAccount: 'ACC-101', toAccount: 'MULE-204', amount: 45000, channel: 'IMPS', deviceId: 'DEV-X99', ipAddress: '172.16.8.44', timestamp: new Date(now - 240000).toISOString() },
                { fromAccount: 'ACC-101', toAccount: 'MULE-205', amount: 45000, channel: 'IMPS', deviceId: 'DEV-X99', ipAddress: '172.16.8.44', timestamp: new Date(now - 180000).toISOString() },
                { fromAccount: 'MULE-204', toAccount: 'MERCH-889', amount: 43500, channel: 'MERCHANT', merchantCategory: 'High-Risk', deviceId: 'DEV-X99', ipAddress: '172.16.8.44', timestamp: new Date(now - 60000).toISOString() },
                { fromAccount: 'MULE-205', toAccount: 'MERCH-889', amount: 44000, channel: 'MERCHANT', merchantCategory: 'High-Risk', deviceId: 'DEV-X99', ipAddress: '172.16.8.44', timestamp: new Date(now).toISOString() }
            );
        }

        const results = [];
        for (const tx of batch) {
            results.push(await ingestSingleTransaction(tx, username, db));
        }
        res.status(201).json({ message: `Simulated ${scenario} (${results.length} transactions).`, results });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

async function seedMasterAdmin() {
    const adminUser = process.env.MASTER_ADMIN_USER || 'master_admin';
    const adminPass = process.env.MASTER_ADMIN_PASS || 'FinLance@2026';
    const db = getDB();
    const existing = await db.collection('users').findOne({ isMasterAdmin: true });
    if (!existing) {
        const passwordHash = await bcrypt.hash(adminPass, 10);
        await db.collection('users').insertOne({
            username: adminUser,
            fullName: 'FinLance Master Admin',
            role: 'Master Administrator',
            type: 'system',
            institution: 'FinLance Protocol',
            email: '',
            emailVerified: true,
            adminVerified: true,
            isMasterAdmin: true,
            passwordHash,
            doj: new Date().toISOString(),
        });
        console.log(`[SEED] Master admin created: ${adminUser}`);
    }
}

async function seedCustomerActivity(db) {
    const customers = [
        { username: 'demo_meera', previousName: 'Meera Rao', fullName: 'Meera Ilango', accountId: 'DEMO-MEERA', amounts: [420, 460, 400, 450, 5200] },
        { username: 'demo_arjun', previousName: 'Arjun Das', fullName: 'Arjun Thamizhselvan', accountId: 'DEMO-ARJUN', amounts: [900, 950, 12400, 875, 910] },
    ];
    for (const { amounts, previousName, ...identity } of customers) {
        let user = await db.collection('users').findOne({ username: identity.username });
        if (!user) {
            user = { ...identity, role: 'customer', demo: true, doj: new Date().toISOString(),
                passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10) };
            await db.collection('users').insertOne(user);
        }
        if (!user.demo || user.accountId !== identity.accountId) continue;
        if (user.fullName === previousName) {
            await db.collection('users').updateOne({ username: identity.username, accountId: identity.accountId, demo: true, fullName: previousName },
                { $set: { fullName: identity.fullName } });
        }
        for (const [index, amount] of amounts.entries()) {
            const date = new Date(user.doj);
            date.setUTCDate(date.getUTCDate() - amounts.length + index);
            date.setUTCHours(12, 0, 0, 0);
            await ingestSingleTransaction({
                txId: user.accountId + '-' + (index + 1), fromAccount: user.accountId,
                toAccount: user.accountId + '-SHOP', amount, channel: 'UPI', timestamp: date.toISOString(),
                deviceId: user.accountId + (amount > 5000 ? '-NEW' : '-PHONE'),
            }, user.username, db);
        }
    }
}

app.listen(PORT, async () => {
    console.log(`FinLance server active on port ${PORT}`);
    try {
        await connectToDB();
        await seedMasterAdmin();
        await seedCustomerActivity(getDB());
        await seedSampleParticipants(getDB());
    } catch (e) {
        console.error('Initial DB connection failed:', e.message);
    }
});
