const express = require('express');
const router = express.Router();
const { getDB } = require('../db');
const { sendOTP } = require('../utils/emailService');
const { signToken, hashPassword, comparePassword, verifyToken, requireAuth } = require('../utils/authMiddleware');

// User Login (Standard JWT issuance)
router.post('/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) {
            return res.status(400).json({ error: 'Username and password are required.' });
        }

        const db = getDB();
        const user = await db.collection('users').findOne({ username });
        if (!user) {
            return res.status(401).json({ error: 'Invalid username or password.' });
        }

        if (!user.passwordHash) {
            return res.status(401).json({ error: 'Invalid username or password.' });
        }

        const isMatch = await comparePassword(password, user.passwordHash);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid username or password.' });
        }

        // Upgrade legacy plain SHA-256 hash to bcrypt if needed
        if (!user.passwordHash.startsWith('$2')) {
            const newHash = await hashPassword(password);
            await db.collection('users').updateOne(
                { username },
                { $set: { passwordHash: newHash } }
            );
        }

        // Stamp activation date on first login for managed users
        if (!user.activationDate) {
            const now = new Date().toISOString();
            await db.collection('users').updateOne(
                { username },
                { $set: { activationDate: now } }
            );
            user.activationDate = now;
        }

        const token = signToken(user);
        const { passwordHash, otp, otpExpiry, ...safeUser } = user;

        res.json({
            success: true,
            token,
            user: safeUser,
        });
    } catch (error) {
        console.error('[User Login Error]:', error);
        res.status(500).json({ error: error.message });
    }
});

// Get Profile & Action History
router.get('/:username', requireAuth, async (req, res) => {
    try {
        if (req.user.username !== req.params.username && !req.user.isMasterAdmin) {
            return res.status(403).json({ error: 'Access denied.' });
        }

        const db = getDB();
        const user = await db.collection('users').findOne({ username: req.params.username });
        if (!user) return res.status(404).json({ error: 'User not found.' });

        const history = await db.collection('actions')
            .find({ username: req.params.username })
            .sort({ timestamp: -1 })
            .limit(15)
            .toArray();

        const { passwordHash, otp, otpExpiry, ...safeUser } = user;
        res.json({ user: safeUser, history });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Create / Update Profile
router.post('/setup', async (req, res) => {
    try {
        const { username, fullName, role, type, email, institution, password } = req.body;
        if (!username || !fullName || !role) {
            return res.status(400).json({ error: 'Username, full name, and role are required.' });
        }

        const db = getDB();
        const existing = await db.collection('users').findOne({ username });

        if (existing) {
            if (!req.user || (req.user.username !== username && !req.user.isMasterAdmin)) {
                return res.status(409).json({ error: 'Username is already registered.' });
            }
        } else if (!password || password.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
        }

        const allowedRoles = ['issuer', 'verifier', 'dual'];
        const safeRole = existing && !req.user?.isMasterAdmin
            ? existing.role
            : (allowedRoles.includes(role) ? role : 'issuer');

        const updateData = {
            username,
            fullName,
            role: safeRole,
            type: type || existing?.type || 'individual',
            email: email ?? existing?.email ?? '',
            institution: institution ?? existing?.institution ?? '',
            emailVerified: existing ? existing.emailVerified : false,
            doj: existing ? existing.doj : new Date().toISOString(),
        };

        if (password && password.length >= 6) {
            updateData.passwordHash = await hashPassword(password);
        }

        await db.collection('users').updateOne(
            { username },
            { $set: updateData },
            { upsert: true }
        );

        const userForToken = { ...(existing || {}), ...updateData };
        const token = signToken(userForToken);
        const { passwordHash: _, otp: __, otpExpiry: ___, ...safeUser } = userForToken;
        res.json({
            message: 'Profile updated successfully.',
            token,
            user: safeUser,
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Send OTP
router.post('/send-otp', requireAuth, async (req, res) => {
    try {
        const { username } = req.body;
        if (!username || (req.user.username !== username && !req.user.isMasterAdmin)) {
            return res.status(403).json({ error: 'Access denied.' });
        }
        const db = getDB();
        const user = await db.collection('users').findOne({ username });
        if (!user) return res.status(404).json({ error: 'User not found.' });

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const expiry = new Date(Date.now() + 10 * 60000); // 10 minutes

        await db.collection('users').updateOne(
            { username },
            { $set: { otp, otpExpiry: expiry } }
        );

        await sendOTP(user.email, otp);
        res.json({ message: 'OTP sent to registered email address.' });
    } catch (error) {
        console.error('Send OTP Error:', error);
        res.status(500).json({ error: 'Failed to send OTP verification email.' });
    }
});

// Verify OTP
router.post('/verify-otp', requireAuth, async (req, res) => {
    try {
        const { username, otp } = req.body;
        if (!username || (req.user.username !== username && !req.user.isMasterAdmin)) {
            return res.status(403).json({ error: 'Access denied.' });
        }
        const db = getDB();
        const user = await db.collection('users').findOne({ username });

        if (!user || user.otp !== otp || new Date() > new Date(user.otpExpiry)) {
            return res.status(400).json({ error: 'Invalid or expired OTP code.' });
        }

        await db.collection('users').updateOne(
            { username },
            { $set: { emailVerified: true }, $unset: { otp: '', otpExpiry: '' } }
        );

        res.json({ message: 'Email verified successfully.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
