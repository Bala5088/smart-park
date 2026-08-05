// server.js — Express + MongoDB backend for Module 1 (Auth & Role Selection)
require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const https = require('https');

const app = express();
app.use(cors());
app.use(express.json());

// ---- MongoDB connection ----
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/parkEasy";

mongoose.connect(MONGO_URI, {
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
})
  .then(() => {
    console.log('✅ MongoDB connected successfully');
    console.log(`📍 Database: ${MONGO_URI.split('/').pop().split('?')[0] || 'parkEasy'}`);
  })
  .catch(err => {
    console.error('❌ MongoDB connection error:', err.message);
    console.log('⚠️ Make sure MongoDB is running locally or check MONGO_URI in .env');
  });

mongoose.connection.on('disconnected', () => {
  console.warn('⚠️ MongoDB disconnected');
});

mongoose.connection.on('error', (err) => {
  console.error('MongoDB runtime error:', err.message);
});

// ---- Schemas ----
const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true }, // hashed
  role: { type: String, enum: ['owner', 'driver'], required: true },
  // owner-only fields
  address: { type: String },
  addressLat: { type: Number },
  addressLng: { type: Number },
  slotCount: { type: Number },
  createdAt: { type: Date, default: Date.now }
});

const slotSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  slotNumber: { type: String, required: true },
  address: { type: String, required: true },
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  isAvailable: { type: Boolean, default: true },
  pricePerHour: { type: Number, default: 0 }
});

const User = mongoose.model('User', userSchema);
const Slot = mongoose.model('Slot', slotSchema);

function geocodeAddress(address) {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams({
      q: address,
      format: 'json',
      limit: '1'
    });
    const url = `https://nominatim.openstreetmap.org/search?${params.toString()}`;

    https.get(url, {
      headers: {
        'User-Agent': 'ParkEasy/1.0 (https://github.com/park-easy)',
        'Accept-Language': 'en'
      }
    }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        if (res.statusCode !== 200) {
          return reject(new Error(`Geocoding failed with status ${res.statusCode}`));
        }
        try {
          const results = JSON.parse(raw);
          if (!results.length) {
            return resolve(null);
          }
          const [location] = results;
          resolve({ lat: Number(location.lat), lng: Number(location.lon) });
        } catch (error) {
          reject(error);
        }
      });
    }).on('error', reject);
  });
}

// ---- Auth routes ----

// Register (owner or driver)
app.post('/api/register', async (req, res) => {
  try {
    const { name, email, password, role, address, slotCount } = req.body;

    if (!name || !email || !password || !role) {
      return res.status(400).json({ error: 'Missing required fields.' });
    }
    if (role === 'owner' && (!address || !slotCount)) {
      return res.status(400).json({ error: 'Owners must provide address and slot count.' });
    }

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({ error: 'Email already registered.' });
    }

    let addressCoords;
    if (role === 'owner') {
      addressCoords = await geocodeAddress(address);
      if (!addressCoords) {
        return res.status(400).json({ error: 'Could not find a valid location for that address.' });
      }
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = new User({
      name,
      email,
      password: hashedPassword,
      role,
      address: role === 'owner' ? address : undefined,
      addressLat: role === 'owner' ? addressCoords.lat : undefined,
      addressLng: role === 'owner' ? addressCoords.lng : undefined,
      slotCount: role === 'owner' ? slotCount : undefined
    });

    await newUser.save();

    // If owner, auto-create empty slot placeholders around their address
    if (role === 'owner') {
      const baseLat = addressCoords.lat;
      const baseLng = addressCoords.lng;
      const slotsToCreate = [];
      for (let i = 1; i <= Number(slotCount); i++) {
        slotsToCreate.push({
          ownerId: newUser._id,
          slotNumber: `${name.split(' ')[0].toUpperCase()}-${i}`,
          address,
          lat: baseLat + (Math.random() - 0.5) * 0.002,
          lng: baseLng + (Math.random() - 0.5) * 0.002,
          isAvailable: true
        });
      }
      await Slot.insertMany(slotsToCreate);
    }

    res.status(201).json({
      message: 'Registration successful.',
      user: { id: newUser._id, name: newUser.name, role: newUser.role }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error during registration.' });
  }
});

// Login
app.post('/api/login', async (req, res) => {
  try {
    const { email, password, role } = req.body;
    const user = await User.findOne({ email, role });

    if (!user) {
      return res.status(404).json({ error: 'No account found for this role/email.' });
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }

    res.json({
      message: 'Login successful.',
      user: { id: user._id, name: user.name, role: user.role }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error during login.' });
  }
});

// ---- Slot routes (used by the navigation demo) ----

// Get all available slots (for the driver map)
app.get('/api/slots/available', async (req, res) => {
  try {
    const slots = await Slot.find({ isAvailable: true });
    res.json(slots);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch slots.' });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚗 Server running on http://localhost:${PORT}`));