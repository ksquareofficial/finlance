const bcrypt = require('bcryptjs');
const { seedSampleParticipants } = require('./sampleParticipants');
const crypto = require('crypto');
const { connectToDB, getDB } = require('./db');
const { computeRiskScore } = require('./fraud');

function hashTx(tx) {
    return crypto.createHash('sha256').update(JSON.stringify(tx)).digest('hex');
}

async function seed() {
    await connectToDB();
    const db = getDB();
    const passHash = await bcrypt.hash('FinLance@123', 10);
    const now = Date.now();

    const users = [
        { username: 'gateway_upi', fullName: 'FinPay Gateway', role: 'issuer', type: 'gateway', institution: 'FinPay India', email: 'gateway@finlance.local', emailVerified: true, adminVerified: true, passwordHash: passHash, doj: new Date().toISOString() },
        { username: 'investigator_1', fullName: 'Arulmozhi Velan (Risk Ops)', role: 'verifier', type: 'bank', institution: 'FinLance Risk Ops', email: 'ops@finlance.local', emailVerified: true, adminVerified: true, passwordHash: passHash, doj: new Date().toISOString() },
        { username: 'dual_auditor', fullName: 'Kavitha Selvam (Compliance)', role: 'dual', type: 'bank', institution: 'Apex Bank Compliance', email: 'audit@finlance.local', emailVerified: true, adminVerified: true, passwordHash: passHash, doj: new Date().toISOString() },
    ];

    for (const u of users) {
        const exists = await db.collection('users').findOne({ username: u.username });
        if (!exists) await db.collection('users').insertOne(u);
    }

    await seedSampleParticipants(db);

    const profiles = [
        { accountId: 'ACC-1001', avgAmount: 1500, txCount: 12, knownDevices: ['DEV-HOME-1'], knownIps: ['10.0.0.12'], trustOffset: 0 },
        { accountId: 'ACC-101', avgAmount: 3000, txCount: 8, knownDevices: ['DEV-OLD-1'], knownIps: ['10.0.0.55'], trustOffset: 0 },
    ];
    for (const p of profiles) {
        await db.collection('account_profiles').updateOne({ accountId: p.accountId }, { $set: p }, { upsert: true });
    }

    const sampleTxs = [
        { txId: 'TXN-1001', fromAccount: 'ACC-1001', toAccount: 'MERCH-RETAIL-01', amount: 1450, channel: 'UPI', merchantCategory: 'Retail', deviceId: 'DEV-HOME-1', ipAddress: '10.0.0.12', geo: 'Chennai, IN', timestamp: new Date(now - 3600000).toISOString(), issuerUsername: 'gateway_upi' },
        { txId: 'TXN-1002', fromAccount: 'ACC-1002', toAccount: 'MERCH-FOOD-04', amount: 720, channel: 'WALLET', merchantCategory: 'Retail', deviceId: 'DEV-HOME-2', ipAddress: '10.0.0.18', geo: 'Bengaluru, IN', timestamp: new Date(now - 2400000).toISOString(), issuerUsername: 'gateway_upi' },
        { txId: 'TXN-2001', fromAccount: 'ACC-101', toAccount: 'MULE-204', amount: 45000, channel: 'IMPS', merchantCategory: 'High-Risk', deviceId: 'DEV-X99', ipAddress: '172.16.8.44', geo: 'Unknown', timestamp: new Date(now - 240000).toISOString(), issuerUsername: 'gateway_upi' },
        { txId: 'TXN-2002', fromAccount: 'ACC-101', toAccount: 'MULE-205', amount: 45000, channel: 'IMPS', merchantCategory: 'High-Risk', deviceId: 'DEV-X99', ipAddress: '172.16.8.44', geo: 'Unknown', timestamp: new Date(now - 180000).toISOString(), issuerUsername: 'gateway_upi' },
        { txId: 'TXN-2003', fromAccount: 'MULE-204', toAccount: 'MERCH-889', amount: 43500, channel: 'MERCHANT', merchantCategory: 'High-Risk', deviceId: 'DEV-X99', ipAddress: '172.16.8.44', geo: 'Unknown', timestamp: new Date(now - 60000).toISOString(), issuerUsername: 'gateway_upi' },
        { txId: 'TXN-2004', fromAccount: 'MULE-205', toAccount: 'MERCH-889', amount: 44000, channel: 'MERCHANT', merchantCategory: 'High-Risk', deviceId: 'DEV-X99', ipAddress: '172.16.8.44', geo: 'Unknown', timestamp: new Date(now).toISOString(), issuerUsername: 'gateway_upi' },
        { txId: 'TXN-3001', fromAccount: 'ACC-LOOP-A', toAccount: 'ACC-LOOP-B', amount: 48000, channel: 'IMPS', deviceId: 'DEV-RING-9', ipAddress: '192.168.9.9', timestamp: new Date(now - 600000).toISOString(), issuerUsername: 'dual_auditor' },
        { txId: 'TXN-3002', fromAccount: 'ACC-LOOP-B', toAccount: 'ACC-LOOP-C', amount: 47500, channel: 'IMPS', deviceId: 'DEV-RING-9', ipAddress: '192.168.9.9', timestamp: new Date(now - 300000).toISOString(), issuerUsername: 'dual_auditor' },
        { txId: 'TXN-3003', fromAccount: 'ACC-LOOP-C', toAccount: 'ACC-LOOP-A', amount: 47000, channel: 'IMPS', deviceId: 'DEV-RING-9', ipAddress: '192.168.9.9', timestamp: new Date(now).toISOString(), issuerUsername: 'dual_auditor' },
    ];

    for (const tx of sampleTxs) {
        const exists = await db.collection('transactions').findOne({ txId: tx.txId });
        if (exists) continue;
        const txHash = hashTx(tx);
        const fraud = await computeRiskScore({ ...tx, txHash }, db);
        await db.collection('transactions').insertOne({
            ...tx,
            txHash,
            dataHash: txHash,
            mode: 'transaction',
            riskScore: fraud.score,
            grade: fraud.grade,
            route: fraud.route,
            approvalStatus: fraud.route === 'INVESTIGATOR_QUEUE' ? 'pending' : 'accepted',
            createdAt: new Date().toISOString(),
        });
    }

    console.log('[SEED] FinLance sample users and transactions seeded successfully.');
    setTimeout(() => process.exit(0), 200);
}

seed().catch((err) => {
    console.error('[SEED] Failed:', err);
    process.exit(1);
});
