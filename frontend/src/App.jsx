import { useState, useEffect } from 'react';
import { API_URL } from './config';

const emptyMenu = { name: '', description: '', category: '', price: '', available: true };
const emptyTable = { table_number: '', capacity: '' };
const emptyBooking = { customer_name: '', phone: '', booking_date: '', booking_time: '', party_size: '', table_id: '' };
const cell = { border: '1px solid #ccc', padding: 6, textAlign: 'left' };
const box = { padding: 20, fontFamily: 'Arial, sans-serif' };

async function api(path, method = 'GET', body) {
  const token = localStorage.getItem('token');
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// The menu endpoint returns { status, items: [...] }, so pull out the list
async function fetchMenu() {
  const data = await api('/api/menu');
  return Array.isArray(data) ? data : (data.items || []);
}

function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    try {
      const data = await api('/api/auth/login', 'POST', { username, password });
      localStorage.setItem('token', data.token);
      onLogin(data.token);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div style={{ ...box, maxWidth: 320 }}>
      <h1>Staff Login</h1>
      <form onSubmit={handleLogin}>
        <div style={{ marginBottom: 10 }}>
          <input placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </div>
        <div style={{ marginBottom: 10 }}>
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <button type="submit">Login</button>
      </form>
      {error && <p style={{ color: 'red' }}>{error}</p>}
    </div>
  );
}

function MenuTab() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(emptyMenu);
  const [editId, setEditId] = useState(null);
  const [error, setError] = useState('');

  async function load() {
    try {
      setItems(await fetchMenu());
    } catch (err) {
      setError(err.message);
    }
  }
  useEffect(() => { load(); }, []);

  async function save(e) {
    e.preventDefault();
    setError('');
    const body = { ...form, price: Number(form.price) };
    try {
      if (editId) await api(`/api/menu/${editId}`, 'PUT', body);
      else await api('/api/menu', 'POST', body);
      setForm(emptyMenu);
      setEditId(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  function startEdit(item) {
    setEditId(item.id);
    setForm({
      name: item.name,
      description: item.description || '',
      category: item.category || '',
      price: item.price,
      available: item.available,
    });
  }

  async function remove(id) {
    if (!window.confirm('Delete this menu item?')) return;
    try {
      await api(`/api/menu/${id}`, 'DELETE');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <h2>Menu Management</h2>
      <form onSubmit={save} style={{ marginBottom: 15 }}>
        <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />{' '}
        <input placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />{' '}
        <input placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />{' '}
        <input placeholder="Price" type="number" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required />{' '}
        <label>
          <input type="checkbox" checked={form.available} onChange={(e) => setForm({ ...form, available: e.target.checked })} /> Available
        </label>{' '}
        <button type="submit">{editId ? 'Update Item' : 'Add Item'}</button>{' '}
        {editId && (
          <button type="button" onClick={() => { setEditId(null); setForm(emptyMenu); }}>Cancel</button>
        )}
      </form>
      {error && <p style={{ color: 'red' }}>{error}</p>}
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <th style={cell}>Name</th>
            <th style={cell}>Description</th>
            <th style={cell}>Category</th>
            <th style={cell}>Price</th>
            <th style={cell}>Available</th>
            <th style={cell}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td style={cell}>{item.name}</td>
              <td style={cell}>{item.description}</td>
              <td style={cell}>{item.category}</td>
              <td style={cell}>{Number(item.price).toFixed(2)}</td>
              <td style={cell}>{item.available ? 'Yes' : 'No'}</td>
              <td style={cell}>
                <button onClick={() => startEdit(item)}>Edit</button>{' '}
                <button onClick={() => remove(item.id)}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TablesTab() {
  const [tables, setTables] = useState([]);
  const [form, setForm] = useState(emptyTable);
  const [error, setError] = useState('');

  async function load() {
    try {
      const data = await api('/api/tables');
      setTables(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    }
  }
  useEffect(() => { load(); }, []);

  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      await api('/api/tables', 'POST', {
        table_number: Number(form.table_number),
        capacity: Number(form.capacity),
      });
      setForm(emptyTable);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(id) {
    if (!window.confirm('Delete this table?')) return;
    try {
      await api(`/api/tables/${id}`, 'DELETE');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <h2>Tables</h2>
      <form onSubmit={save} style={{ marginBottom: 15 }}>
        <input placeholder="Table number" type="number" value={form.table_number} onChange={(e) => setForm({ ...form, table_number: e.target.value })} required />{' '}
        <input placeholder="Capacity" type="number" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} required />{' '}
        <button type="submit">Add Table</button>
      </form>
      {error && <p style={{ color: 'red' }}>{error}</p>}
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <th style={cell}>Table No.</th>
            <th style={cell}>Capacity</th>
            <th style={cell}>Action</th>
          </tr>
        </thead>
        <tbody>
          {tables.map((t) => (
            <tr key={t.id}>
              <td style={cell}>{t.table_number}</td>
              <td style={cell}>{t.capacity}</td>
              <td style={cell}><button onClick={() => remove(t.id)}>Delete</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BookingsTab() {
  const [bookings, setBookings] = useState([]);
  const [tables, setTables] = useState([]);
  const [form, setForm] = useState(emptyBooking);
  const [error, setError] = useState('');

  async function load() {
    try {
      const b = await api('/api/bookings');
      setBookings(Array.isArray(b) ? b : []);
      const t = await api('/api/tables');
      setTables(Array.isArray(t) ? t : []);
    } catch (err) {
      setError(err.message);
    }
  }
  useEffect(() => { load(); }, []);

  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      await api('/api/bookings', 'POST', {
        ...form,
        party_size: Number(form.party_size),
        table_id: form.table_id ? Number(form.table_id) : null,
      });
      setForm(emptyBooking);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function cancel(id) {
    if (!window.confirm('Cancel this booking?')) return;
    try {
      await api(`/api/bookings/${id}`, 'DELETE');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <h2>Table Bookings</h2>
      <form onSubmit={save} style={{ marginBottom: 15 }}>
        <input placeholder="Customer name" value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} required />{' '}
        <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />{' '}
        <input type="date" value={form.booking_date} onChange={(e) => setForm({ ...form, booking_date: e.target.value })} required />{' '}
        <input type="time" value={form.booking_time} onChange={(e) => setForm({ ...form, booking_time: e.target.value })} required />{' '}
        <input placeholder="Party size" type="number" value={form.party_size} onChange={(e) => setForm({ ...form, party_size: e.target.value })} required />{' '}
        <select value={form.table_id} onChange={(e) => setForm({ ...form, table_id: e.target.value })}>
          <option value="">No table</option>
          {tables.map((t) => (
            <option key={t.id} value={t.id}>Table {t.table_number} (seats {t.capacity})</option>
          ))}
        </select>{' '}
        <button type="submit">Book</button>
      </form>
      {error && <p style={{ color: 'red' }}>{error}</p>}
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <th style={cell}>Customer</th>
            <th style={cell}>Phone</th>
            <th style={cell}>Date</th>
            <th style={cell}>Time</th>
            <th style={cell}>Party</th>
            <th style={cell}>Action</th>
          </tr>
        </thead>
        <tbody>
          {bookings.map((b) => (
            <tr key={b.id}>
              <td style={cell}>{b.customer_name}</td>
              <td style={cell}>{b.phone}</td>
              <td style={cell}>{String(b.booking_date).slice(0, 10)}</td>
              <td style={cell}>{String(b.booking_time).slice(0, 5)}</td>
              <td style={cell}>{b.party_size}</td>
              <td style={cell}><button onClick={() => cancel(b.id)}>Cancel</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OrdersTab() {
  const [tables, setTables] = useState([]);
  const [menu, setMenu] = useState([]);
  const [orders, setOrders] = useState([]);
  const [tableId, setTableId] = useState('');
  const [qty, setQty] = useState({});
  const [bill, setBill] = useState(null);
  const [error, setError] = useState('');

  async function load() {
    try {
      const t = await api('/api/tables');
      setTables(Array.isArray(t) ? t : []);
      setMenu(await fetchMenu());
      const o = await api('/api/orders');
      setOrders(Array.isArray(o) ? o : []);
    } catch (err) {
      setError(err.message);
    }
  }
  useEffect(() => { load(); }, []);

  async function placeOrder() {
    setError('');
    const items = Object.entries(qty)
      .filter(([, q]) => Number(q) > 0)
      .map(([id, q]) => ({ menu_item_id: Number(id), quantity: Number(q) }));
    if (items.length === 0) {
      setError('Choose at least one item with a quantity.');
      return;
    }
    try {
      await api('/api/orders', 'POST', {
        table_id: tableId ? Number(tableId) : null,
        items,
      });
      setQty({});
      setTableId('');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function showBill(id) {
    try {
      setBill(await api(`/api/orders/${id}/bill`));
    } catch (err) {
      setError(err.message);
    }
  }

  async function markPaid(id) {
    try {
      await api(`/api/orders/${id}/pay`, 'PUT');
      await load();
      if (bill && bill.bill.id === id) showBill(id);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <h2>New Order</h2>
      <p>
        <select value={tableId} onChange={(e) => setTableId(e.target.value)}>
          <option value="">No table (takeaway)</option>
          {tables.map((t) => (
            <option key={t.id} value={t.id}>Table {t.table_number}</option>
          ))}
        </select>
      </p>
      <table style={{ borderCollapse: 'collapse', width: '100%', marginBottom: 10 }}>
        <thead>
          <tr>
            <th style={cell}>Item</th>
            <th style={cell}>Price</th>
            <th style={cell}>Quantity</th>
          </tr>
        </thead>
        <tbody>
          {menu.filter((m) => m.available).map((m) => (
            <tr key={m.id}>
              <td style={cell}>{m.name}</td>
              <td style={cell}>{Number(m.price).toFixed(2)}</td>
              <td style={cell}>
                <input
                  type="number"
                  min="0"
                  style={{ width: 70 }}
                  value={qty[m.id] || ''}
                  onChange={(e) => setQty({ ...qty, [m.id]: e.target.value })}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button onClick={placeOrder}>Place Order</button>
      {error && <p style={{ color: 'red' }}>{error}</p>}

      <h2>Orders</h2>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <th style={cell}>Order #</th>
            <th style={cell}>Table</th>
            <th style={cell}>Total</th>
            <th style={cell}>Paid</th>
            <th style={cell}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => {
            const table = tables.find((t) => t.id === o.table_id);
            return (
              <tr key={o.id}>
                <td style={cell}>{o.id}</td>
                <td style={cell}>{table ? table.table_number : 'Takeaway'}</td>
                <td style={cell}>{Number(o.total).toFixed(2)}</td>
                <td style={cell}>{o.paid ? 'Yes' : 'No'}</td>
                <td style={cell}>
                  <button onClick={() => showBill(o.id)}>View Bill</button>{' '}
                  {!o.paid && <button onClick={() => markPaid(o.id)}>Mark Paid</button>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {bill && (
        <div style={{ marginTop: 20, border: '1px solid #999', padding: 15, maxWidth: 420 }}>
          <h3>Bill for Order #{bill.bill.id}</h3>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <th style={cell}>Item</th>
                <th style={cell}>Qty</th>
                <th style={cell}>Price</th>
                <th style={cell}>Line Total</th>
              </tr>
            </thead>
            <tbody>
              {bill.items.map((i, idx) => (
                <tr key={idx}>
                  <td style={cell}>{i.name}</td>
                  <td style={cell}>{i.quantity}</td>
                  <td style={cell}>{Number(i.unit_price).toFixed(2)}</td>
                  <td style={cell}>{Number(i.line_total).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>Subtotal: {Number(bill.bill.subtotal).toFixed(2)}</p>
          <p>Tax: {Number(bill.bill.tax).toFixed(2)}</p>
          <p><strong>Total: {Number(bill.bill.total).toFixed(2)}</strong></p>
          <p>Status: {bill.bill.paid ? 'Paid' : 'Unpaid'}</p>
          <button onClick={() => setBill(null)}>Close</button>
        </div>
      )}
    </div>
  );
}

function App() {
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [tab, setTab] = useState('menu');

  function logout() {
    localStorage.removeItem('token');
    setToken(null);
  }

  if (!token) return <Login onLogin={setToken} />;

  const tabs = [
    { id: 'menu', label: 'Menu', view: <MenuTab /> },
    { id: 'tables', label: 'Tables', view: <TablesTab /> },
    { id: 'bookings', label: 'Bookings', view: <BookingsTab /> },
    { id: 'orders', label: 'Orders & Billing', view: <OrdersTab /> },
  ];

  return (
    <div style={box}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>Restaurant Management</h1>
        <button onClick={logout}>Logout</button>
      </div>
      <div style={{ marginBottom: 20 }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{ marginRight: 8, fontWeight: tab === t.id ? 'bold' : 'normal' }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.find((t) => t.id === tab).view}
    </div>
  );
}

export default App;
