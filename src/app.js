const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');

const env = require('./config/env');
const routes = require('./routes');
const { errorHandler, notFound } = require('./middlewares/errorHandler.middleware');
const { apiLimiter, publicLimiter } = require('./middlewares/rateLimiter.middleware');

const app = express();

app.use(helmet());
// Browsers refuse a wildcard origin together with cookies, so list the real front-end URL(s)
// in CLIENT_URL (comma separated), e.g. CLIENT_URL=http://localhost:5173,https://app.example.com
const allowedOrigins = String(env.clientUrl).split(',').map((o) => o.trim()).filter(Boolean);
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true); // no origin = Postman / server-to-server
      cb(new Error('Origin not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(morgan(env.nodeEnv === 'development' ? 'dev' : 'combined'));
app.use('/api/v1/public', publicLimiter, require('./modules/public/public.routes'));
app.use('/api/v1', apiLimiter, routes);

app.get('/', (req, res) => {
  res.json({ success: true, message: 'Cric League API is running' });
});



app.use(notFound);
app.use(errorHandler);

module.exports = app;
