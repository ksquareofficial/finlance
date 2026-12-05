const sampleNames = {
    'ACC-1001': 'Isha Menon',
    'ACC-1002': 'Kabir Shah',
    'ACC-101': 'Anika Roy',
    'MULE-204': 'Dev Raman',
    'MULE-205': 'Tara Sen',
    'ACC-LOOP-A': 'Nila Das',
    'ACC-LOOP-B': 'Ravi Iyer',
    'ACC-LOOP-C': 'Maya Sethi',
    'MERCH-RETAIL-01': 'Mint Street Retail',
    'MERCH-FOOD-04': 'Cedar Kitchen',
    'MERCH-889': 'Harbor Trading',
    'DEMO-MEERA-SHOP': 'Lakeview Groceries',
    'DEMO-ARJUN-SHOP': 'Park Road Market',
};

async function seedSampleParticipants(db) {
    const users = db.collection('users');
    for (const [accountId, fullName] of Object.entries(sampleNames)) {
        if (await users.findOne({ accountId })) continue;
        const base = 'sample_' + accountId.toLowerCase().replaceAll('-', '_');
        let username = base;
        let suffix = 1;
        while (await users.findOne({ username })) username = base + '_' + suffix++;
        await users.insertOne({ username, accountId, fullName, role: 'customer', demo: true,
            type: accountId.startsWith('MERCH') || accountId.endsWith('-SHOP') ? 'merchant' : 'individual',
            doj: new Date().toISOString() });
    }
}
module.exports = { seedSampleParticipants };
