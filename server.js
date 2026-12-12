const express = require('express');
const path = require('node:path');
const { existsSync, readFileSync } = require('node:fs');
const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const mysql = require('mysql2/promise');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const { rateLimit } = require('express-rate-limit');

const envFile = path.join(__dirname, '.env');
if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
}

const port = Number(process.env.PORT || 80);
const deriveKey = promisify(scrypt);

const studentProgrammes = [
    'Bachelor of Computer Science (Artificial Intelligence)',
    'Bachelor of Engineering (Mechatronics)',
    'Bachelor of Science (Applied Mathematics)'
];

const students = {
    table: 'students',
    id: 'student_id',
    pattern: /^STU-[A-Z0-9]{1,20}$/,
    detail: 'programme',
    extra: 'year_of_study',
    fields: "student_id, full_name, email, programme, year_of_study, 'student' AS role"
};

const staff = {
    table: 'staff',
    id: 'staff_id',
    pattern: /^STF-[A-Z0-9]{1,20}$/,
    detail: 'department',
    extra: 'role',
    fields: 'staff_id, full_name, email, department, role'
};

for (const name of ['DB_HOST', 'DB_USER', 'DB_PASSWORD']) {
    if (!process.env[name]) {
        throw new Error(`Set ${name} in .env or in the server environment.`);
    }
}

const caPath = process.env.DB_SSL_CA;
if (process.env.DB_HOST.toLowerCase().endsWith('.rds.amazonaws.com') && !caPath) {
    throw new Error('Set DB_SSL_CA to the AWS RDS certificate bundle.');
}

const db = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'uni_db',
    connectionLimit: 8,
    ssl: caPath ? {
        ca: readFileSync(path.resolve(__dirname, caPath), 'utf8'),
        rejectUnauthorized: true,
        verifyIdentity: true
    } : undefined
});

async function hashPassword(password) {
    const salt = randomBytes(16);
    const key = await deriveKey(password, salt, 32);
    return `${salt.toString('hex')}:${key.toString('hex')}`;
}

async function verifyPassword(password, stored) {
    const valid = typeof stored === 'string' &&
        /^[a-f0-9]{32}:(?:[a-f0-9]{64}|[a-f0-9]{128})$/.test(stored);

    const [salt, key] = valid
        ? stored.split(':')
        : ['0'.repeat(32), '0'.repeat(64)];

    const expected = Buffer.from(key, 'hex');
    const actual = await deriveKey(password, Buffer.from(salt, 'hex'), expected.length);

    return timingSafeEqual(actual, expected) && valid;
}

function invalid(message) {
    throw Object.assign(new Error(message), { code: 'INVALID_RECORD' });
}

function readStaffRole(role, fallback = null) {
    if (role === undefined) return fallback;
    if (role !== 'staff' && role !== 'admin') {
        invalid('Choose Staff or Admin.');
    }
    return role;
}

function readRecord(body, config, creating) {
    const id = String(body?.[config.id] ?? '').trim().toUpperCase();
    const name = String(body?.full_name ?? '').trim();
    const email = String(body?.email ?? '').trim().toLowerCase();
    const detail = String(body?.[config.detail] ?? '').trim();
    const year = Number(body?.year_of_study);
    const password = body?.password;

    if (creating && !config.pattern.test(id)) {
        invalid(`Use an ID such as ${config === students ? 'STU-1001' : 'STF-1001'}.`);
    }

    if (!name || name.length > 120 || !detail || detail.length > 120 ||
        email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        invalid('Enter a valid name, email and programme or department.');
    }

    if (config === students && !studentProgrammes.includes(detail)) {
        invalid('Choose a programme from the list.');
    }
    
    if (config === students && (!Number.isInteger(year) || year < 1 || year > 8)) {
        invalid('Year of study must be between 1 and 8.');
    }

    const passwordProvided = password !== undefined && password !== '';

    if ((creating || passwordProvided) &&
        (typeof password !== 'string' || password.length < 12 || password.length > 128)) {
        invalid('Use a password with 12 to 128 characters.');
    }

    return { id, name, email, detail, year, password };
}

function allow(...roles) {
    return (req, res, next) => {
        if (!roles.includes(req.account.role)) {
            return res.status(403).json({ error: 'You do not have permission for this action.' });
        }
        next();
    };
}

async function createAdmin() {
    const [staff_id, full_name, email, department] = process.argv.slice(3);
    const password = randomBytes(18).toString('base64url');
    const account = readRecord({ staff_id, full_name, email, department, password }, staff, true);

    await db.execute(
        `INSERT INTO staff
         (staff_id, full_name, email, department, role, password_hash)
         VALUES (?, ?, ?, ?, 'admin', ?)`,
        [account.id, account.name, account.email, account.detail, await hashPassword(password)]
    );

    console.log(`Admin ID: ${account.id}\nPassword: ${password}`);
}

async function startServer() {
    const secret = process.env.SESSION_SECRET;
    if (!secret || secret.length < 32) {
        throw new Error('Set SESSION_SECRET to at least 32 characters.');
    }

    const app = express();
    app.set('trust proxy', 1);
    const api = express.Router();

    const sessionStore = new MySQLStore({}, db);

    if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);

    const cookie = {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.COOKIE_SECURE === 'true'
    };

    app.use('/api/intranet', api);

    api.use((req, res, next) => {
        res.set('Cache-Control', 'no-store');

        if (['POST', 'PUT', 'DELETE'].includes(req.method) && !req.is('application/json')) {
            return res.status(415).json({ error: 'Send an application/json request.' });
        }
        next();
    });

    api.use(express.json({ limit: '8kb' }));

    api.use(session({
        name: 'nexu.sid',
        secret,
        store: sessionStore,
        resave: false,
        saveUninitialized: false,
        cookie: { ...cookie, maxAge: 60 * 60 * 1000 }
    }));

    const loginLimit = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 15,
        skipSuccessfulRequests: true,
        message: { error: 'Too many attempts. Try again in 15 minutes.' }
    });

    api.post('/login', loginLimit, async (req, res) => {
        const id = String(req.body?.id ?? '').trim().toUpperCase();
        const password = req.body?.password;

        if (typeof password !== 'string' || !password || password.length > 128) {
            return res.status(400).json({ error: 'Enter your ID and password.' });
        }

        const config = students.pattern.test(id) ? students : staff;
        let account;

        if (config.pattern.test(id)) {
            [[account]] = await db.execute(
                `SELECT password_hash FROM ${config.table} WHERE ${config.id} = ?`,
                [id]
            );
        }

        if (!await verifyPassword(password, account?.password_hash)) {
            return res.status(401).json({ error: 'Incorrect ID or password.' });
        }

        await promisify(req.session.regenerate.bind(req.session))();
        req.session.accountId = id;
        req.session.accountVersion = account.password_hash;
        await promisify(req.session.save.bind(req.session))();

        res.json({ page: config === students ? '/student.html' : '/staff.html' });
    });

    api.post('/logout', (req, res, next) => {
        req.session.destroy(error => {
            if (error) return next(error);

            res.clearCookie('nexu.sid', cookie);
            res.sendStatus(204);
        });
    });

    api.use(async (req, res, next) => {
        const { accountId, accountVersion } = req.session;

        if (accountId && accountVersion) {
            const config = students.pattern.test(accountId) ? students : staff;
            [[req.account]] = await db.execute(
                `SELECT ${config.fields} FROM ${config.table}
                 WHERE ${config.id} = ? AND password_hash = ?`,
                [accountId, accountVersion]
            );
        }

        if (!req.account) return res.status(401).json({ error: 'Please sign in.' });
        next();
    });

    api.get('/me', (req, res) => {
        const account = req.account;

        if (account.role === 'admin') {
            return res.json({ ...account, programmes: studentProgrammes });
        }

        res.json(account);
    });

        api.put('/me', async (req, res) => {
        const name = typeof req.body?.full_name === 'string'
            ? req.body.full_name.trim()
            : '';

        const email = typeof req.body?.email === 'string'
            ? req.body.email.trim().toLowerCase()
            : '';

        if (!name || name.length > 120) {
            return res.status(400).json({
                error: 'Enter a full name of up to 120 characters.'
            });
        }

        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ error: 'Enter a valid email address.' });
        }

        const config = req.account.role === 'student' ? students : staff;
        const accountId = req.account[config.id];

        const [result] = await db.execute(
            `UPDATE ${config.table}
             SET full_name = ?, email = ?
             WHERE ${config.id} = ? AND password_hash = ?`,
            [name, email, accountId, req.session.accountVersion]
        );

        if (!result.affectedRows) {
            return res.status(409).json({
                error: 'Your account changed. Please sign in again and retry.'
            });
        }

        return res.sendStatus(204);
    });

        api.post('/me/password', allow('student'), loginLimit, async (req, res) => {
        const { currentPassword, newPassword } = req.body ?? {};

        if (typeof currentPassword !== 'string' ||
            currentPassword.length === 0 || currentPassword.length > 128) {
            return res.status(400).json({ error: 'Enter your current password.' });
        }

        if (typeof newPassword !== 'string' ||
            newPassword.length < 12 || newPassword.length > 128) {
            return res.status(400).json({
                error: 'Use a new password with 12 to 128 characters.'
            });
        }

        const currentHash = req.session.accountVersion;

        if (!await verifyPassword(currentPassword, currentHash)) {
            return res.status(400).json({ error: 'Your current password is incorrect.' });
        }

        const newHash = await hashPassword(newPassword);
        const [result] = await db.execute(
            `UPDATE students
             SET password_hash = ?
             WHERE student_id = ? AND password_hash = ?`,
            [newHash, req.account.student_id, currentHash]
        );

        if (!result.affectedRows) {
            return res.status(409).json({
                error: 'Your password changed during this request. Sign in again and retry.'
            });
        }

        res.clearCookie('nexu.sid', cookie);
        res.sendStatus(204);
    });

    for (const config of [students, staff]) {
        const isStudent = config === students;
        const route = `/${config.table}`;

        api.get(route, allow('staff', 'admin'), async (req, res) => {
            const viewingOtherStaff = !isStudent && req.account.role === 'staff';
            const filter = viewingOtherStaff ? 'WHERE staff_id <> ?' : '';
            const params = viewingOtherStaff ? [req.account.staff_id] : [];

            const [rows] = await db.execute(
                `SELECT ${config.fields}
                 FROM ${config.table}
                 ${filter}
                 ORDER BY full_name, ${config.id}`,
                params
            );

            res.json(rows);
        });

        api.post(route, allow('admin'), async (req, res) => {
            const { id, name, email, detail, year, password } =
                readRecord(req.body, config, true);
            const extra = isStudent ? year : readStaffRole(req.body?.role, 'staff');

            await db.execute(
                `INSERT INTO ${config.table}
                 (${config.id}, full_name, email, ${config.detail}, ${config.extra}, password_hash)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [id, name, email, detail, extra, await hashPassword(password)]
            );

            res.status(201).json({ id });
        });

        api.put(`${route}/:id`, allow('admin'), async (req, res) => {
            const id = req.params.id.toUpperCase();
            const { name, email, detail, year, password } =
                readRecord(req.body, config, false);

            if (isStudent) {
                const newHash = password ? await hashPassword(password) : null;

                const [result] = await db.execute(
                    `UPDATE students
                     SET full_name = ?,
                         email = ?,
                         programme = ?,
                         year_of_study = ?,
                         password_hash = COALESCE(?, password_hash)
                     WHERE student_id = ?`,
                    [name, email, detail, year, newHash, id]
                );

                if (!result.affectedRows) {
                    return res.status(404).json({ error: 'Student record not found.' });
                }

                return res.sendStatus(204);
            }

            const role = readStaffRole(req.body?.role);

            if (id === req.account.staff_id && role === 'staff') {
                return res.status(403).json({
                    error: 'You cannot change your own Admin role to Staff.'
                });
            }

            const newHash = password ? await hashPassword(password) : null;

            const [result] = await db.execute(
                `UPDATE staff AS target_staff
                 JOIN staff AS acting_staff
                   ON acting_staff.staff_id = ? AND acting_staff.role = 'admin'
                 SET target_staff.full_name = ?,
                     target_staff.email = ?,
                     target_staff.department = ?,
                     target_staff.role = COALESCE(?, target_staff.role),
                     target_staff.password_hash = COALESCE(?, target_staff.password_hash)
                 WHERE target_staff.staff_id = ?`,
                [req.account.staff_id, name, email, detail, role, newHash, id]
            );

            if (!result.affectedRows) {
                return res.status(404).json({ error: 'Staff record unavailable.' });
            }

            res.sendStatus(204);
        });

        api.delete(`${route}/:id`, allow('admin'), async (req, res) => {
            const scope = isStudent ? '' : " AND role = 'staff'";
            const [result] = await db.execute(
                `DELETE FROM ${config.table} WHERE ${config.id} = ?${scope}`,
                [req.params.id.toUpperCase()]
            );

            if (!result.affectedRows) {
                return res.status(404).json({ error: 'Deletable record not found.' });
            }

            res.sendStatus(204);
        });
    }

    api.use((error, req, res, next) => {
        if (res.headersSent) return next(error);

        if (error.code === 'INVALID_RECORD') {
            return res.status(400).json({ error: error.message });
        }
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ error: 'This ID or email is already in use.' });
        }
        if (error.type === 'entity.parse.failed') {
            return res.status(400).json({ error: 'Invalid JSON request.' });
        }
        if (error.status === 413) {
            return res.status(413).json({ error: 'The request is too large.' });
        }

        console.error('Intranet error:', error.code || error.name);
        res.status(503).json({ error: 'Intranet unavailable. Check the server terminal.' });
    });

    app.use('/assets', express.static(path.join(__dirname, 'assets')));
    app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

    const publicFiles = [
        'index.html', 'admissions.html', 'campus-life.html', 'contact.html',
        'intranet.html', 'news.html', 'research.html', 'staff.html', 'student.html',
        'style.css', 'script.js', 'portal.js'
    ];

    for (const file of publicFiles) {
        app.get(`/${file}`, (req, res) => res.sendFile(path.join(__dirname, file)));
    }

    await sessionStore.onReady();

    console.log('MySQL session store ready.');

    app.listen(port, '0.0.0.0', () => {
        console.log(`Nexu University running on port ${port}`);
    });
}

if (process.argv[2] === '--create-admin') {
    createAdmin()
        .catch(error => {
            if (error.code === 'ER_DUP_ENTRY') {
                console.error('This staff ID or email already exists.');
            } else {
                console.error(error.code === 'INVALID_RECORD' ? error.message : error.code || error.name);
            }
            process.exitCode = 1;
        })
        .finally(() => db.end());
} else {
    startServer().catch(error => {
        console.error('Failed to start Nexu University:', error.code || error.name);
        process.exitCode = 1;
    });
}