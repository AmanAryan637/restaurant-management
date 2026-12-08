const express = require('express');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
require('dotenv').config();

const router = express.Router();
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
const TAX_RATE = 0.05; // 5% tax, change if needed

// Create the new tables if they don't exist yet
pool.query(`
  CREATE TABLE IF NOT EXISTS restaurant_tables (
    id SERIAL PRIMARY KEY,
    table_number INT UNIQUE NOT NULL,
    capacity INT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id SERIAL PRIMARY KEY,
    customer_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    booking_date DATE NOT NULL,
    booking_time TIME NOT NULL,
    party_size INT NOT NULL,
    table_id INT REFERENCES restaurant_tables(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    table_id INT REFERENCES restaurant_tables(id) ON DELETE SET NULL,
    subtotal NUMERIC(10,2) NOT NULL,
    tax NUMERIC(10,2) NOT NULL,
    total NUMERIC(10,2) NOT NULL,
    paid BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS order_items (
    id SERIAL PRIMARY KEY,
    order_id INT REFERENCES orders(id) ON DELETE CASCADE,
    menu_item_id INT REFERENCES menu_items(id),
    name VARCHAR(100) NOT NULL,
    quantity INT NOT NULL,
    unit_price NUMERIC(10,2) NOT NULL
  );
`).catch(err => console.error('Table setup failed:', err.message));

// Staff login check (same logic as the menu routes)
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token provided' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

// ---------- TABLES (staff) ----------
router.get('/api/tables', requireAuth, async (req, res) => {
  const result = await pool.query('SELECT * FROM restaurant_tables ORDER BY table_number');
  res.json(result.rows);
});

router.post('/api/tables', requireAuth, async (req, res) => {
  const { table_number, capacity } = req.body;
  if (!table_number || !capacity) return res.status(400).json({ error: 'table_number and capacity are required' });
  try {
    const result = await pool.query(
      'INSERT INTO restaurant_tables (table_number, capacity) VALUES ($1, $2) RETURNING *',
      [table_number, capacity]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: 'Table number may already exist' });
  }
});

router.delete('/api/tables/:id', requireAuth, async (req, res) => {
  await pool.query('DELETE FROM restaurant_tables WHERE id = $1', [req.params.id]);
  res.json({ message: 'Table deleted' });
});

// ---------- BOOKINGS ----------
// Public: customers can book
router.post('/api/bookings', async (req, res) => {
  const { customer_name, phone, booking_date, booking_time, party_size, table_id } = req.body;
  if (!customer_name || !phone || !booking_date || !booking_time || !party_size) {
    return res.status(400).json({ error: 'customer_name, phone, booking_date, booking_time and party_size are required' });
  }
  const result = await pool.query(
    `INSERT INTO bookings (customer_name, phone, booking_date, booking_time, party_size, table_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [customer_name, phone, booking_date, booking_time, party_size, table_id || null]
  );
  res.status(201).json(result.rows[0]);
});

// Staff: view all bookings
router.get('/api/bookings', requireAuth, async (req, res) => {
  const result = await pool.query('SELECT * FROM bookings ORDER BY booking_date, booking_time');
  res.json(result.rows);
});

router.delete('/api/bookings/:id', requireAuth, async (req, res) => {
  await pool.query('DELETE FROM bookings WHERE id = $1', [req.params.id]);
  res.json({ message: 'Booking cancelled' });
});

// ---------- ORDERS (staff) ----------
// Body: { "table_id": 1, "items": [ { "menu_item_id": 2, "quantity": 3 } ] }
router.post('/api/orders', requireAuth, async (req, res) => {
  const { table_id, items } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'items must be a non-empty list' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let subtotal = 0;
    const lines = [];

    for (const item of items) {
      const menu = await client.query('SELECT id, name, price FROM menu_items WHERE id = $1', [item.menu_item_id]);
      if (menu.rows.length === 0) throw new Error(`Menu item ${item.menu_item_id} not found`);
      const { name, price } = menu.rows[0];
      subtotal += Number(price) * item.quantity;
      lines.push({ menu_item_id: item.menu_item_id, name, quantity: item.quantity, unit_price: price });
    }

    const tax = +(subtotal * TAX_RATE).toFixed(2);
    const total = +(subtotal + tax).toFixed(2);

    const order = await client.query(
      'INSERT INTO orders (table_id, subtotal, tax, total) VALUES ($1, $2, $3, $4) RETURNING *',
      [table_id || null, subtotal.toFixed(2), tax.toFixed(2), total.toFixed(2)]
    );
    const orderId = order.rows[0].id;

    for (const line of lines) {
      await client.query(
        `INSERT INTO order_items (order_id, menu_item_id, name, quantity, unit_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [orderId, line.menu_item_id, line.name, line.quantity, line.unit_price]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ ...order.rows[0], items: lines });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

// List all orders
router.get('/api/orders', requireAuth, async (req, res) => {
  const result = await pool.query('SELECT * FROM orders ORDER BY created_at DESC');
  res.json(result.rows);
});

// Bill for one order (printable receipt data)
router.get('/api/orders/:id/bill', requireAuth, async (req, res) => {
  const order = await pool.query('SELECT * FROM orders WHERE id = $1', [req.params.id]);
  if (order.rows.length === 0) return res.status(404).json({ error: 'Order not found' });
  const items = await pool.query(
    'SELECT name, quantity, unit_price, (quantity * unit_price) AS line_total FROM order_items WHERE order_id = $1',
    [req.params.id]
  );
  res.json({ bill: order.rows[0], items: items.rows });
});

// Mark an order as paid
router.put('/api/orders/:id/pay', requireAuth, async (req, res) => {
  const result = await pool.query('UPDATE orders SET paid = TRUE WHERE id = $1 RETURNING *', [req.params.id]);
  if (result.rows.length === 0) return res.status(404).json({ error: 'Order not found' });
  res.json(result.rows[0]);
});

module.exports = router;
