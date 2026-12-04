const { computeRiskScore } = require('./fraud');

async function replayScenario() {
    const stream = [
        [0, 'Buyer 1', 'Shop', 650, false],
        [1, 'A', 'B', 2400, true],
        [2, 'Buyer 2', 'Shop', 720, false],
        [3, 'B', 'C', 2300, true],
        [4, 'Buyer 3', 'Shop', 500, false],
        [6, 'C', 'A', 2250, true],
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
