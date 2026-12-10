import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { generalLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import profileRoutes from './routes/profile.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import meetingsRoutes from './routes/meetings.routes.js';
import chatRoutes from './routes/chat.routes.js';
import filesRoutes from './routes/files.routes.js';
import whiteboardRoutes from './routes/whiteboard.routes.js';
import intelligenceRoutes from './routes/intelligence.routes.js';
import teamflowRoutes from './routes/teamflow.routes.js';
import historyRoutes from './routes/history.routes.js';
import projectsRoutes from './routes/projects.routes.js';
import walkthroughRoutes from './routes/walkthrough.routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (env.corsOrigins.includes(origin) || env.corsOrigins.includes('*')) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} is not allowed by CORS`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization']
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use('/api', generalLimiter);

  app.use('/api', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/meetings', meetingsRoutes);
  app.use('/api/meetings', chatRoutes);
  app.use('/api/meetings', filesRoutes);
  app.use('/api/meetings', whiteboardRoutes);
  app.use('/api/meetings', intelligenceRoutes);
  app.use('/api/teamflow', teamflowRoutes);
  app.use('/api/history', historyRoutes);
  app.use('/api/projects', projectsRoutes);
  app.use('/api/walkthrough', walkthroughRoutes);

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}
