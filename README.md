# AI-Powered Dashboard Template

<p align="center">
  <img src="https://img.shields.io/badge/version-1.0.0-blue.svg" alt="Version 1.0.0"/>
  <img src="https://img.shields.io/badge/next.js-14.0+-black.svg" alt="Next.js 14.0+"/>
  <img src="https://img.shields.io/badge/license-MIT-green.svg" alt="MIT License"/>
  <img src="https://img.shields.io/badge/react-18.2+-blue.svg" alt="React 18.2+"/>
</p>

A modern, AI-powered analytics dashboard template built with Next.js and Chart.js. Features predictive insights, anomaly detection, and a clean, responsive design for intelligent data visualization.

## What's Included

- Next.js 14 with App Router architecture
- Chart.js integration with react-chartjs-2
- AI insights card components
- Predictive analytics visualizations
- Anomaly detection indicators
- Responsive grid layout system
- ESLint + Prettier code quality
- Jest + React Testing Library
- Docker multi-stage build with health checks
- CI/CD pipeline via GitHub Actions
- NXM template metadata

## Features

- **Predictive Insights**: AI-driven forecasting displayed in intuitive cards
- **Anomaly Detection**: Real-time system monitoring with anomaly alerts
- **Interactive Charts**: Chart.js powered data visualizations
- **Responsive Design**: Optimized for desktop and mobile viewports
- **Modern Stack**: Next.js 14, React 18, Chart.js 4
- **Type Safety**: PropTypes and robust component architecture
- **Code Quality**: ESLint + Prettier enforced standards
- **Dockerized**: Multi-stage Dockerfile with HEALTHCHECK
- **CI/CD Ready**: GitHub Actions workflow
- **Performance**: Optimized builds with Next.js static generation

## Quick Start

### Prerequisites

- Node.js 20 or higher
- npm, yarn, or pnpm

### Installation

```bash
# Clone the repository
git clone https://github.com/amanhammadK/ai-powered-dashboard-template.git
cd ai-powered-dashboard-template

# Install dependencies
npm install

# Set up environment
cp .env.example .env.local
```

### Development

```bash
# Start development server
npm run dev

# Open http://localhost:3000
```

### Testing

```bash
# Run test suite
npm test
```

### Production Build

```bash
# Build for production
npm run build

# Start production server
npm start
```

## Project Structure

```
ai-powered-dashboard-template/
├── .github/
│   └── workflows/
│       └── ci.yml              # GitHub Actions CI pipeline
├── src/
│   └── pages/
│       └── index.js            # Main dashboard page
├── __tests__/
│   └── index.test.js           # Dashboard tests
├── .env.example               # Environment variables template
├── .gitignore                 # Git ignore rules
├── .prettierrc                # Prettier configuration
├── Dockerfile                 # Multi-stage Docker build
├── eslint.config.js           # ESLint configuration
├── jest.config.js             # Jest configuration
├── nxm.yaml                   # NXM template metadata
├── package.json               # Project dependencies
└── README.md                  # This file
```

## Configuration

### Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `NEXT_PUBLIC_APP_URL` | Public URL of the application | No |
| `NEXT_PUBLIC_GA_ID` | Google Analytics tracking ID | No |

### Customizing the Dashboard

The dashboard layout uses CSS Grid for responsive design. Modify `src/pages/index.js` to:

- Add new insight cards
- Change grid column layout
- Integrate real API data sources
- Customize styling and themes

## Deployment

### Docker

```bash
# Build the image
docker build -t ai-powered-dashboard .

# Run the container
docker run -p 3000:3000 ai-powered-dashboard
```

### Vercel (Recommended)

```bash
npm install -g vercel
vercel --prod
```

### Other Platforms

- **Netlify**: Connect repo and set build command to `npm run build`
- **AWS Amplify**: Configure build settings for Next.js
- **Railway**: Deploy via Dockerfile

## Development Guide

### Adding a New Chart

1. Install chart.js components as needed
2. Create a new chart component
3. Add it to the dashboard grid

```javascript
import { Line } from 'react-chartjs-2';

export default function TrendChart({ data }) {
    return <Line data={data} />;
}
```

### Adding AI Insights

```javascript
export default function InsightCard({ title, insight, type }) {
    return (
        <div className={`insight-card ${type}`}>
            <h3>{title}</h3>
            <p>{insight}</p>
        </div>
    );
}
```

### Code Style

- ESLint with Next.js and Prettier configs
- Run `npm run lint` to check
- Run `npm test` before submitting PRs

## License

MIT License — see [LICENSE](LICENSE) for details.

---

<p align="center">
  Built with Next.js and ❤️
</p>
