# NestJS Reclaim Protocol Integration

A robust NestJS module for integrating with the Reclaim Protocol, featuring built-in security middleware, Docker support, and TypeScript.

## Features

- 🔒 Complete Reclaim Protocol integration
- 🛡️ Built-in security middleware
- 🐳 Docker and Docker Compose support
- 📦 PNPM package management
- ⚡ Bun runtime for improved performance
- 🔑 Environment-based configuration
- ✨ TypeScript support
- 🚦 Request validation
- 🔄 Rate limiting
- 🏗️ Built-in compression

## Prerequisites

- Node.js >= 18
- PNPM
- Bun
- Docker & Docker Compose (optional)

## Installation

1. Clone the repository:

```bash
git clone <repository-url>
cd <project-name>
```

2. Install dependencies:

```bash
pnpm install
```

3. Set up environment variables:

```bash
cp .env.example .env
```

4. Update the `.env` file with your Reclaim Protocol credentials:

```env
RECLAIM_APP_ID=your_app_id
RECLAIM_APP_SECRET=your_app_secret
RECLAIM_CALLBACK_URL=https://your-api.com/reclaim/receive-proofs
```

## Running the Application

### Development

```bash
# Development mode
pnpm run start:dev

# Watch mode
pnpm run start:watch
```

### Production

```bash
# Build
pnpm run build

# Start production server
pnpm run start:prod
```

### Docker

```bash
# Build and start containers
docker compose up --build

# Run in detached mode
docker compose up -d

# Stop containers
docker compose down
```

## API Endpoints

### Generate Proof Request Configuration

```http
POST /reclaim/generate-config
Content-Type: application/json

{
  "provider": "google",
  "contextMessage": "Optional message",
  "additionalParams": {}
}
```

### Receive Proofs

```http
POST /reclaim/receive-proofs
Content-Type: application/json

{
  // Proof data from Reclaim Protocol
}
```

### List Available Providers

```http
GET /reclaim/providers
```

## Security Features

The application includes several security measures:

- Helmet for secure HTTP headers
- Rate limiting (100 requests per 15 minutes per IP)
- Request size limiting (10kb)
- XSS protection
- HTTP Parameter Pollution protection
- Request validation
- CORS configuration

## Configuration

### Provider Configuration

Providers are configured in `config/provider.config.ts`:

```typescript
export const PROVIDER_MAPPINGS: ProviderMapping[] = [
  {
    name: 'google',
    providerId: 'google-login-v1',
    additionalParams: {
      // Provider-specific parameters
    },
  },
  // Add more providers as needed
];
```

### Environment Variables

| Variable               | Description                          | Required |
| ---------------------- | ------------------------------------ | -------- |
| `RECLAIM_APP_ID`       | Your Reclaim Protocol App ID         | Yes      |
| `RECLAIM_APP_SECRET`   | Your Reclaim Protocol App Secret     | Yes      |
| `RECLAIM_CALLBACK_URL` | Callback URL for receiving proofs    | Yes      |
| `PORT`                 | Server port (default: 3000)          | No       |
| `NODE_ENV`             | Environment (development/production) | No       |

## Client Integration

Example client-side integration:

```typescript
async function initializeReclaim() {
  try {
    // Step 1: Fetch configuration
    const response = await fetch('/reclaim/generate-config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        provider: 'google',
        contextMessage: 'Optional message',
      }),
    });

    const { reclaimProofRequestConfig } = await response.json();

    // Step 2: Initialize ReclaimProofRequest
    const reclaimProofRequest = await ReclaimProofRequest.fromJsonString(
      reclaimProofRequestConfig,
    );

    // Step 3: Start verification session
    await reclaimProofRequest.startSession({
      onSuccess: (proofs) => {
        console.log('Verification successful:', proofs);
      },
      onError: (error) => {
        console.error('Verification failed:', error);
      },
    });
  } catch (error) {
    console.error('Error:', error);
  }
}
```

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Support

For support with the Reclaim Protocol integration, please visit [Reclaim Protocol Documentation
