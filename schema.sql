-- Database creation script
-- Run this to initialize the database tables

-- Drop tables if they exist
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS items;
DROP TABLE IF EXISTS feedbacks;

-- Create tables
CREATE TABLE items (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    price_half DECIMAL(10, 2) NOT NULL,
    price_full DECIMAL(10, 2) NOT NULL,
    image_url VARCHAR(500),
    is_daily_special BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE orders (
    id SERIAL PRIMARY KEY,
    customer_name VARCHAR(255) NOT NULL,
    customer_phone VARCHAR(50) NOT NULL,
    customer_address TEXT NOT NULL,
    payment_method VARCHAR(50) NOT NULL, -- 'COD' or 'Online Payment'
    payment_status VARCHAR(50) DEFAULT 'Pending', -- 'Pending', 'Paid'
    status VARCHAR(50) DEFAULT 'Pending', -- 'Pending', 'Cleared', 'Rejected'
    total_price DECIMAL(10, 2) NOT NULL,
    order_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE order_items (
    id SERIAL PRIMARY KEY,
    order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
    item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
    item_name VARCHAR(255) NOT NULL,
    portion VARCHAR(10) NOT NULL, -- 'Half' or 'Full'
    quantity INTEGER NOT NULL DEFAULT 1,
    price DECIMAL(10, 2) NOT NULL -- Price of the selected portion * quantity
);

CREATE TABLE feedbacks (
    id SERIAL PRIMARY KEY,
    customer_name VARCHAR(255) NOT NULL,
    feedback_text TEXT NOT NULL,
    rating INTEGER CHECK (rating >= 1 AND rating <= 5),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Seed initial data
INSERT INTO items (name, description, price_half, price_full, image_url, is_daily_special) VALUES
('Classic Cheese Pizza', 'Delicious mozzarella cheese pizza with rich tomato base and crusty edges.', 150.00, 280.00, 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&q=80&w=400', true),
('Spicy Chicken Burger', 'Crispy spicy chicken breast fillet, lettuce, tomato, and special burger sauce.', 90.00, 160.00, 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&q=80&w=400', false),
('Creamy Carbonara Pasta', 'Silky white sauce pasta tossed with mushroom, garlic, and grated parmesan cheese.', 120.00, 220.00, 'https://images.unsplash.com/photo-1612874742237-6526221588e3?auto=format&fit=crop&q=80&w=400', true),
('Chocolate Lava Cake', 'Delectable chocolate dessert cake with a molten warm chocolate center.', 70.00, 130.00, 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&q=80&w=400', false),
('Crunchy Garlic Bread', 'Toasted bread loaded with garlic butter, parsley, and melted cheese.', 60.00, 110.00, 'https://images.unsplash.com/photo-1573140247632-f8fd74997d5c?auto=format&fit=crop&q=80&w=400', false);
