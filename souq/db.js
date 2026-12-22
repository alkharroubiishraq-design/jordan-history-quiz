import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export function openDb(dir) {
  mkdirSync(join(dir, 'uploads'), { recursive: true });
  const db = new DatabaseSync(join(dir, 'souq.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('customer','merchant','captain','admin')),
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      password TEXT NOT NULL,
      city TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('active','pending','blocked')),
      created_at INTEGER NOT NULL,
      UNIQUE (phone, role)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS shops (
      id INTEGER PRIMARY KEY,
      owner_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT NOT NULL,
      about TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY,
      shop_id INTEGER NOT NULL REFERENCES shops(id),
      name TEXT NOT NULL,
      about TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      price INTEGER NOT NULL CHECK (price > 0),
      old_price INTEGER,
      image TEXT NOT NULL,
      try_image TEXT,   -- صورة القطعة بدون خلفية، لتجربة اللبس بالكاميرا
      try_anchor TEXT,  -- مكان الكتفين بالصورة: [x1,y1,x2,y2] من 0 لـ 1
      active INTEGER NOT NULL DEFAULT 1,
      search TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS products_shop ON products(shop_id);
    CREATE TABLE IF NOT EXISTS variants (
      id INTEGER PRIMARY KEY,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      size TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '',
      stock INTEGER NOT NULL CHECK (stock >= 0)
    );
    CREATE INDEX IF NOT EXISTS variants_product ON variants(product_id);
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY,
      customer_id INTEGER NOT NULL REFERENCES users(id),
      shop_id INTEGER NOT NULL REFERENCES shops(id),
      captain_id INTEGER REFERENCES users(id),
      status TEXT NOT NULL,
      settled INTEGER NOT NULL DEFAULT 0,
      subtotal INTEGER NOT NULL,
      fee INTEGER NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      city TEXT NOT NULL,
      area TEXT NOT NULL,
      address TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS orders_customer ON orders(customer_id);
    CREATE INDEX IF NOT EXISTS orders_shop ON orders(shop_id);
    CREATE INDEX IF NOT EXISTS orders_captain ON orders(captain_id);
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      variant_id INTEGER REFERENCES variants(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      image TEXT NOT NULL,
      size TEXT NOT NULL,
      color TEXT NOT NULL,
      price INTEGER NOT NULL,
      qty INTEGER NOT NULL CHECK (qty > 0)
    );
    CREATE INDEX IF NOT EXISTS items_order ON order_items(order_id);
    CREATE TABLE IF NOT EXISTS order_events (
      id INTEGER PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      action TEXT NOT NULL,
      at INTEGER NOT NULL
    );
  `);
  return db;
}

export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
