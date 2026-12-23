const mongoose = require('mongoose');
const config = require('./config');
const app = require('./app');

let server;

const shutdown = async (signal) => {
  console.log(`\n${signal} received, shutting down…`);
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  process.exit(0);
};

mongoose.connect(config.MONGODB_URI)
  .then(() => {
    console.log('✅ Connected to MongoDB');
    server = app.listen(config.PORT, '0.0.0.0', () => {
      console.log(`🚀 Server running on port ${config.PORT} (${config.NODE_ENV})`);
      console.log(`📱 API accessible at: http://localhost:${config.PORT}/api`);
      console.log(`🏥 Health check: http://localhost:${config.PORT}/api/health`);
    });
    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        console.error(`❌ Port ${config.PORT} is already in use. Stop the other server or set PORT in backend/.env.`);
      } else {
        console.error('❌ Server error:', error);
      }
      process.exit(1);
    });
  })
  .catch((error) => {
    console.error('❌ MongoDB connection error:', error.message);
    process.exit(1);
  });

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  console.error('❌ Unhandled Promise Rejection:', err);
  process.exit(1);
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
  console.error('❌ Uncaught Exception:', err);
  process.exit(1);
});

module.exports = app;
