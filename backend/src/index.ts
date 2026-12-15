import './env.js';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import { verifyMailer } from './lib/mailer.js';
import { requestLogger } from './middleware/requestLogger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

// Routes
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import sessionRoutes from './routes/session.js';
import productRoutes from './routes/products.js';
import floorRoutes from './routes/floors.js';
import paymentConfigRoutes from './routes/payment-config.js';
import orderRoutes from './routes/orders.js';
import paymentRoutes from './routes/payments.js';
import reportRoutes from './routes/reports.js';
import eventRoutes from './routes/events.js';
import branchRoutes from './routes/branches.js';
import selfOrderRoutes from './routes/self-order.js';
import productImageRoutes from './routes/product-images.js';

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
}));
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});
app.use(requestLogger);
app.use(
  express.json({
    limit: '1mb',
    // Keep the raw bytes so payment webhooks can be signature-verified.
    verify: (req, _res, buf) => {
      (req as typeof req & { rawBody?: Buffer }).rawBody = buf;
    },
  }),
);
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

app.use('/uploads', express.static(path.resolve(process.env.UPLOAD_DIR || './uploads')));


app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/session', sessionRoutes);
app.use('/api/categories', productRoutes.categories);
app.use('/api/products', productRoutes.products);
app.use('/api/floors', floorRoutes);
app.use('/api/payment-config', paymentConfigRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/branches', branchRoutes);
app.use('/api/self-order', selfOrderRoutes);
app.use('/api/product-images', productImageRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

const server = app.listen(PORT, () => {
  console.log(`\n Café POS Backend running on http://localhost:${PORT}`);
  console.log(`   Environment: ${process.env.NODE_ENV || 'development'}\n`);
  void verifyMailer();
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `\n Port ${PORT} is already in use (another backend or app is listening).\n` +
        `   Fix: stop that process, or set PORT to a free port in backend/.env\n` +
        `   Windows: netstat -ano | findstr :${PORT}   then   taskkill /PID <pid> /F\n`
    );
  } else {
    console.error('Server failed to start:', err);
  }
  process.exit(1);
});

export default app;
