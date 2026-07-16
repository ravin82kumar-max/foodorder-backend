const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// PostgreSQL database connection pool
const poolConfig = process.env.DATABASE_URL
  ? { 
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL.includes('localhost') || process.env.DATABASE_URL.includes('127.0.0.1')
        ? false 
        : { rejectUnauthorized: false }
    }
  : {
      user: process.env.DB_USER,
      host: process.env.DB_HOST,
      database: process.env.DB_NAME,
      password: process.env.DB_PASSWORD,
      port: process.env.DB_PORT,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
    };

const pool = new Pool(poolConfig);

// Test DB Connection
pool.connect((err, client, release) => {
  if (err) {
    console.error('Error acquiring client', err.stack);
  } else {
    console.log('Successfully connected to PostgreSQL');
    release();
  }
});

// ==========================================
// 1. MENU ITEMS API (Customer & Admin)
// ==========================================

// Get all food items
app.get('/api/items', async (req, res) => {
  try {
    const { daily_special } = req.query;
    let query = 'SELECT * FROM items ORDER BY id DESC';
    const params = [];

    if (daily_special === 'true') {
      query = 'SELECT * FROM items WHERE is_daily_special = true ORDER BY id DESC';
    }

    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (error) {
    console.error('Error fetching items:', error);
    res.status(500).json({ error: 'Server error fetching food items' });
  }
});

// Admin: Add a new food item
app.post('/api/items', async (req, res) => {
  const { name, description, price_half, price_full, image_url, is_daily_special } = req.body;
  
  if (!name || price_half === undefined || price_full === undefined) {
    return res.status(400).json({ error: 'Name, price_half, and price_full are required' });
  }

  try {
    const query = `
      INSERT INTO items (name, description, price_half, price_full, image_url, is_daily_special)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
    `;
    const { rows } = await pool.query(query, [
      name,
      description || '',
      price_half,
      price_full,
      image_url || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&q=80&w=400',
      is_daily_special || false
    ]);
    res.status(201).json(rows[0]);
  } catch (error) {
    console.error('Error adding item:', error);
    res.status(500).json({ error: 'Server error adding food item' });
  }
});

// Admin: Update a food item
app.put('/api/items/:id', async (req, res) => {
  const { id } = req.params;
  const { name, description, price_half, price_full, image_url, is_daily_special } = req.body;

  if (!name || price_half === undefined || price_full === undefined) {
    return res.status(400).json({ error: 'Name, price_half, and price_full are required' });
  }

  try {
    const query = `
      UPDATE items
      SET name = $1, description = $2, price_half = $3, price_full = $4, image_url = $5, is_daily_special = $6
      WHERE id = $7
      RETURNING *
    `;
    const { rows } = await pool.query(query, [
      name,
      description,
      price_half,
      price_full,
      image_url,
      is_daily_special,
      id
    ]);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Item not found' });
    }

    res.json(rows[0]);
  } catch (error) {
    console.error('Error updating item:', error);
    res.status(500).json({ error: 'Server error updating food item' });
  }
});

// Admin: Delete a food item
app.delete('/api/items/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const { rowCount } = await pool.query('DELETE FROM items WHERE id = $1', [id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Item not found' });
    }
    res.json({ message: 'Food item deleted successfully' });
  } catch (error) {
    console.error('Error deleting item:', error);
    res.status(500).json({ error: 'Server error deleting food item' });
  }
});

// ==========================================
// 2. ORDER PROCESSING API
// ==========================================

// Customer: Place an order
app.post('/api/orders', async (req, res) => {
  const { customer_name, customer_phone, customer_address, payment_method, payment_status, items, total_price } = req.body;

  if (!customer_name || !customer_phone || !customer_address || !payment_method || !items || !items.length || total_price === undefined) {
    return res.status(400).json({ error: 'Missing required order details' });
  }

  const client = await pool.connect();
  try {
    // Start transaction
    await client.query('BEGIN');

    // Create the order metadata
    // payment_status: if 'Online Payment', it can be set to 'Paid' instantly for simplicity, or 'Pending' until admin clears. User says "which order is paid in online. how many members will be remember paid." We will default Online Payment status to 'Paid' based on user selection or allow toggle.
    const initialPaymentStatus = payment_method === 'Online Payment' ? (payment_status || 'Paid') : 'Pending';

    const orderQuery = `
      INSERT INTO orders (customer_name, customer_phone, customer_address, payment_method, payment_status, status, total_price)
      VALUES ($1, $2, $3, $4, $5, 'Pending', $6)
      RETURNING *
    `;
    const orderResult = await client.query(orderQuery, [
      customer_name,
      customer_phone,
      customer_address,
      payment_method,
      initialPaymentStatus,
      total_price
    ]);

    const newOrder = orderResult.rows[0];

    // Create the order items
    const itemInsertQuery = `
      INSERT INTO order_items (order_id, item_id, item_name, portion, quantity, price)
      VALUES ($1, $2, $3, $4, $5, $6)
    `;

    for (const item of items) {
      await client.query(itemInsertQuery, [
        newOrder.id,
        item.item_id,
        item.item_name,
        item.portion, // 'Half' or 'Full'
        item.quantity,
        item.price // portion price * quantity
      ]);
    }

    // Commit transaction
    await client.query('COMMIT');
    res.status(201).json(newOrder);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error placing order:', error);
    res.status(500).json({ error: 'Server error placing your order' });
  } finally {
    client.release();
  }
});

// ==========================================
// 3. ADMIN DASHBOARD & ORDERS MANAGEMENT
// ==========================================

// Get all orders from today
app.get('/api/admin/orders/today', async (req, res) => {
  try {
    // Date filter: orders placed today
    const query = `
      SELECT o.*, 
        json_agg(
          json_build_object(
            'id', oi.id,
            'item_id', oi.item_id,
            'item_name', oi.item_name,
            'portion', oi.portion,
            'quantity', oi.quantity,
            'price', oi.price
          )
        ) AS items
      FROM orders o
      LEFT JOIN order_items oi ON o.id = oi.order_id
      WHERE o.order_date = CURRENT_DATE
      GROUP BY o.id
      ORDER BY o.created_at DESC
    `;
    const { rows } = await pool.query(query);
    res.json(rows);
  } catch (error) {
    console.error('Error fetching today\'s orders:', error);
    res.status(500).json({ error: 'Server error fetching admin orders' });
  }
});

// Admin: Update order status (Cleared, Rejected)
app.put('/api/admin/orders/:id/status', async (req, res) => {
  const { id } = req.params;
  const { status } = req.body; // 'Cleared' or 'Rejected' or 'Pending'

  if (!status || !['Pending', 'Cleared', 'Rejected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status value' });
  }

  try {
    const { rows } = await pool.query(
      'UPDATE orders SET status = $1 WHERE id = $2 RETURNING *',
      [status, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    res.json(rows[0]);
  } catch (error) {
    console.error('Error updating order status:', error);
    res.status(500).json({ error: 'Server error updating order status' });
  }
});

// Admin: Update payment status (Paid, Pending)
app.put('/api/admin/orders/:id/payment', async (req, res) => {
  const { id } = req.params;
  const { payment_status } = req.body; // 'Paid' or 'Pending'

  if (!payment_status || !['Paid', 'Pending'].includes(payment_status)) {
    return res.status(400).json({ error: 'Invalid payment status' });
  }

  try {
    const { rows } = await pool.query(
      'UPDATE orders SET payment_status = $1 WHERE id = $2 RETURNING *',
      [payment_status, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    res.json(rows[0]);
  } catch (error) {
    console.error('Error updating payment status:', error);
    res.status(500).json({ error: 'Server error updating payment status' });
  }
});

// Admin: Delete all orders
app.delete('/api/admin/orders', async (req, res) => {
  try {
    await pool.query('DELETE FROM orders');
    res.json({ message: 'All orders deleted successfully' });
  } catch (error) {
    console.error('Error deleting all orders:', error);
    res.status(500).json({ error: 'Server error deleting all orders' });
  }
});

// ==========================================
// 4. CUSTOMER FEEDBACK API
// ==========================================

// Submit customer feedback
app.post('/api/feedbacks', async (req, res) => {
  const { customer_name, feedback_text, rating } = req.body;

  if (!customer_name || !feedback_text || !rating) {
    return res.status(400).json({ error: 'Customer name, feedback text, and rating are required' });
  }

  try {
    const query = `
      INSERT INTO feedbacks (customer_name, feedback_text, rating)
      VALUES ($1, $2, $3)
      RETURNING *
    `;
    const { rows } = await pool.query(query, [customer_name, feedback_text, parseInt(rating)]);
    res.status(201).json(rows[0]);
  } catch (error) {
    console.error('Error submitting feedback:', error);
    res.status(500).json({ error: 'Server error submitting feedback' });
  }
});

// Get all feedbacks
app.get('/api/feedbacks', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM feedbacks ORDER BY created_at DESC');
    res.json(rows);
  } catch (error) {
    console.error('Error fetching feedbacks:', error);
    res.status(500).json({ error: 'Server error fetching feedbacks' });
  }
});

// ==========================================
// 5. AUTHENTICATION API
// ==========================================

// Login endpoint
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const normalizedEmail = email.trim().toLowerCase();

  if (normalizedEmail === 'admin' || normalizedEmail === 'admin@feastflow.com') {
    if (password === 'admin') {
      return res.json({
        success: true,
        user: {
          email: 'admin@feastflow.com',
          role: 'admin'
        }
      });
    } else {
      return res.status(401).json({ error: 'Incorrect admin password' });
    }
  }

  // Any other email/password gets logged in as customer
  return res.json({
    success: true,
    user: {
      email: normalizedEmail,
      role: 'customer'
    }
  });
});

// Start Server
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
