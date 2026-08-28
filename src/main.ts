import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    // Preserve rawBody for Stripe webhook signature verification
    rawBody: true,
  });

  const config = app.get(ConfigService);
  const port = config.get<number>('port', 3000);
  const frontendUrl = config.get<string>('frontendUrl', 'http://localhost:5173');

  // FRONTEND_URL may be a comma-separated list of allowed origins.
  // Pass them as an array so CORS reflects only the single matching origin
  // instead of emitting an invalid comma-separated header value.
  const allowedOrigins = frontendUrl
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  // ── Security headers ──────────────────────────────────────────────
  app.use(
    helmet({
      // X-Frame-Options: DENY — prevent clickjacking
      frameguard: { action: 'deny' },

      // X-Content-Type-Options: nosniff — prevent MIME-type sniffing
      noSniff: true,

      // Strict-Transport-Security: enforce HTTPS for 1 year, include sub-domains
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },

      // X-XSS-Protection: legacy browsers (modern CSP supersedes this)
      xssFilter: true,

      // Referrer-Policy: only send referrer on same origin
      referrerPolicy: { policy: 'same-origin' },

      // Content-Security-Policy
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"], // required for Swagger UI
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameSrc: ["'none'"],
          upgradeInsecureRequests: [],
        },
      },
    }),
  );

  // ── CORS ──────────────────────────────────────────────────────────
  app.enableCors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  // ── Global prefix ─────────────────────────────────────────────────
  app.setGlobalPrefix('api/v1');

  // ── Validation ────────────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // ── Swagger ───────────────────────────────────────────────────────
  const swaggerConfig = new DocumentBuilder()
    .setTitle('LintWise API')
    .setDescription('AI-Powered Code Review Tool API')
    .setVersion('1.0.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'access-token',
    )
    .addServer(`http://localhost:${port}`)
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: { persistAuthorization: true },
  });

  // ── Graceful shutdown ─────────────────────────────────────────────
  app.enableShutdownHooks();

  await app.listen(port);
  console.log(`🚀 LintWise API running on http://localhost:${port}/api/v1`);
  console.log(`📚 Swagger docs at   http://localhost:${port}/api/docs`);
}

bootstrap();
