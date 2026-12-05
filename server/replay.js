const { computeRiskScore } = require('./fraud');

async function replayScenario() {
    const stream = [
        [0, 'ACC-1001', 'MERCH-RETAIL-01', 650, false],
        [1, 'ACC-LOOP-A', 'ACC-LOOP-B', 2400, true],
        [2, 'ACC-1002', 'MERCH-RETAIL-01', 720, false],
        [3, 'ACC-LOOP-B', 'ACC-LOOP-C', 2300, true],
        [4, 'ACC-101', 'MERCH-RETAIL-01', 500, false],
        [6, 'ACC-LOOP-C', 'ACC-LOOP-A', 2250, true],
    ];
    const history = [];
    const events = [];
    for (const [minute, fromAccount, toAccount, amount, ring] of stream) {
        const tx = { txId: 'SIM-' + (events.length + 1), fromAccount, toAccount, amount, channel: 'UPI',
            timestamp: new Date(Date.UTC(2026, 0, 1, 12, minute)).toISOString() };
        const profileMap = new Map([[fromAccount, {}]]);
        const score = async allRecords => {
            const result = await computeRiskScore(tx, null, { allRecords, profileMap });
            return { score: result.score, alert: result.route === 'INVESTIGATOR_QUEUE', reasons: result.flags.map(f => f.message) };
        };
        events.push({ ...tx, minute, ring, isolated: await score([]), connected: await score(history) });
        history.push(tx);
    }
    return events;
}

module.exports = { replayScenario };
