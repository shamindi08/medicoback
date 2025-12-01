require('dotenv').config();
require('express-async-errors');
const express = require('express');
const cors = require('cors');
const app = express();
const { connectDB } = require('./src/config/db');
const routes = require('./src/routes');
const { errorHandler } = require('./src/middlewares/errorHandler');
const cron = require('node-cron');
const stockChecker = require('./src/cron/stockChecker');

// Enable CORS for all origins (for development)
app.use(cors({
  origin: '*',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());
app.use('/api', routes);

app.use(errorHandler);

const PORT = process.env.PORT || 4000;

connectDB()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
    // schedule stock check every day at 02:00
    cron.schedule('0 2 * * *', stockChecker);
  })
  .catch((err) => {
    console.error('Failed to start', err);
    process.exit(1);
  });
