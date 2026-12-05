const sampleNames = {
    'ACC-1001': ['Isha Menon', 'Kayalvizhi Selvan'],
    'ACC-1002': ['Kabir Shah', 'Kavin Arul'],
    'ACC-101': ['Anika Roy', 'Thenmozhi Mani'],
    'MULE-204': ['Dev Raman', 'Senthil Kumaran'],
    'MULE-205': ['Tara Sen', 'Tamilarasi Velan'],
    'ACC-LOOP-A': ['Nila Das', 'Nila Murugan'],
    'ACC-LOOP-B': ['Ravi Iyer', 'Vetri Maran'],
    'ACC-LOOP-C': ['Maya Sethi', 'Malar Kannan'],
    'MERCH-RETAIL-01': ['Mint Street Retail', 'Mullai Angadi'],
    'MERCH-FOOD-04': ['Cedar Kitchen', 'Marudham Unavagam'],
    'MERCH-889': ['Harbor Trading', 'Kaveri Vanigam'],
    'DEMO-MEERA-SHOP': ['Lakeview Groceries', 'Kurinji Maligai'],
    'DEMO-ARJUN-SHOP': ['Park Road Market', 'Vaigai Sandhai'],
};

async function seedSampleParticipants(db) {
    const users = db.collection('users');
    const operators = [
        ['investigator_1', 'ops@finlance.local', 'Aarav Nair (Risk Ops)', 'Arulmozhi Velan (Risk Ops)'],
        ['dual_auditor', 'audit@finlance.local', 'Priya Menon (Compliance)', 'Kavitha Selvam (Compliance)'],
    ];
    for (const [username, email, previousName, fullName] of operators) {
        await users.updateOne({ username, email, fullName: previousName }, { $set: { fullName } });
    }
    for (const [accountId, [previousName, fullName]] of Object.entries(sampleNames)) {
        const existing = await users.findOne({ accountId });
        if (existing) {
            if (existing.demo && existing.fullName === previousName) {
                await users.updateOne({ accountId, demo: true, fullName: previousName }, { $set: { fullName } });
            }
            continue;
        }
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
