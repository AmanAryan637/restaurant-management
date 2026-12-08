require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// Creates the tables if they do not exist yet
async function createTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS staff (
      id SERIAL PRIMARY KEY,
      username VARCHAR(50) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role VARCHAR(20) NOT NULL DEFAULT 'staff'
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS menu_items (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      description TEXT,
      category VARCHAR(50),
      price NUMERIC(10,2) NOT NULL,
      available BOOLEAN NOT NULL DEFAULT TRUE
    )
  `);
}

// Checks that the request carries a valid login token
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ status: 'error', message: 'Login required' });
  }
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ status: 'error', message: 'Invalid or expired login' });
  }
}

app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW() AS now');
    res.json({ status: 'ok', time: result.rows[0].now });
  } catch (err) {
    console.error('HEALTH ERROR:', err);
    res.status(500).json({
      status: 'error',
      message: err.message || err.code || String(err) || 'Unknown database error'
    });
  }
});

// ---------- Staff login ----------

app.post('/api/auth/register', async (req, res) => {
  const { username, password, role } = req.body;
  if (!username || !password) {
    return res.status(400).json({ status: 'error', message: 'Username and password are required' });
  }
  try {
    const hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      'INSERT INTO staff (username, password_hash, role) VALUES ($1, $2, $3) RETURNING id, username, role',
      [username, hash, role || 'staff']
    );
    res.status(201).json({ status: 'ok', user: result.rows[0] });
  } catch (err) {
    console.error('REGISTER ERROR:', err);
    res.status(400).json({
      status: 'error',
      message: err.code === '23505' ? 'Username already exists' : 'Could not create user'
    });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const result = await pool.query('SELECT * FROM staff WHERE username = $1', [username]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ status: 'error', message: 'Invalid username or password' });
    }
    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '50h' }
    );
    res.json({ status: 'ok', token, role: user.role });
  } catch (err) {
    console.error('LOGIN ERROR:', err);
    res.status(500).json({ status: 'error', message: 'Login failed' });
  }
});

// ---------- Menu management ----------

// List all menu items (public)
app.get('/api/menu', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM menu_items ORDER BY id');
    res.json({ status: 'ok', items: result.rows });
  } catch (err) {
    console.error('MENU LIST ERROR:', err);
    res.status(500).json({ status: 'error', message: 'Could not load menu' });
  }
});

// Add a menu item (staff only)
app.post('/api/menu', requireAuth, async (req, res) => {
  const { name, description, category, price, available } = req.body;
  if (!name || price === undefined) {
    return res.status(400).json({ status: 'error', message: 'Name and price are required' });
  }
  try {
    const result = await pool.query(
      `INSERT INTO menu_items (name, description, category, price, available)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [name, description || null, category || null, price, available ?? true]
    );
    res.status(201).json({ status: 'ok', item: result.rows[0] });
  } catch (err) {
    console.error('MENU ADD ERROR:', err);
    res.status(400).json({ status: 'error', message: 'Could not add menu item' });
  }
});

// Edit a menu item (staff only). Send only the fields you want to change.
app.put('/api/menu/:id', requireAuth, async (req, res) => {
  const { name, description, category, price, available } = req.body;
  try {
    const result = await pool.query(
      `UPDATE menu_items SET
         name = COALESCE($1, name),
         description = COALESCE($2, description),
         category = COALESCE($3, category),
         price = COALESCE($4, price),
         available = COALESCE($5, available)
       WHERE id = $6 RETURNING *`,
      [name ?? null, description ?? null, category ?? null, price ?? null, available ?? null, req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ status: 'error', message: 'Menu item not found' });
    }
    res.json({ status: 'ok', item: result.rows[0] });
  } catch (err) {
    console.error('MENU UPDATE ERROR:', err);
    res.status(400).json({ status: 'error', message: 'Could not update menu item' });
  }
});

// Delete a menu item (staff only)
app.delete('/api/menu/:id', requireAuth, async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM menu_items WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ status: 'error', message: 'Menu item not found' });
    }
    res.json({ status: 'ok', deletedId: result.rows[0].id });
  } catch (err) {
    console.error('MENU DELETE ERROR:', err);
    res.status(400).json({ status: 'error', message: 'Could not delete menu item' });
  }
});

app.use(require('./routes/extra'));

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await createTables();

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (err) {
    console.error('DATABASE STARTUP ERROR:', err);
    process.exit(1);
  }
}

startServer();