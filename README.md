# FinLit
### AI-Powered SIP Decision Support and Financial Goal Impact Simulator

FinLit is an AI-powered financial decision-support platform designed to help investors make informed decisions about their Systematic Investment Plans (SIPs).

During periods of market volatility, investors often consider reducing, skipping, or temporarily suspending their SIP contributions without fully understanding the potential long-term consequences.

FinLit addresses this problem by providing an interactive environment where users can simulate different SIP scenarios, evaluate projected wealth outcomes, track financial goals, and receive AI-assisted financial insights.

## Problem Statement

Traditional investment platforms primarily focus on displaying portfolio performance and investment information. However, they often provide limited assistance in helping investors understand the long-term impact of changing their ongoing SIP contributions.

FinLit aims to bridge this gap by transforming investment decisions into measurable, scenario-based financial insights.

## Key Features

### 1. SIP Decision Simulator
- Simulates four SIP contribution scenarios: Continue, Reduce, Skip, and SIP Suspension.
- Compares projected investment outcomes across different annualised return assumptions.
- Evaluates the potential impact of changes in monthly contributions.
- Provides a comparative view of long-term wealth projections.

### 2. Personalised Investment Dashboard
- Guest-first dashboard with sample investment data.
- Authenticated user accounts for personalised portfolio management.
- Track investment amounts, monthly SIP contributions, and investment duration.
- Manage individual investments and financial goals.

### 3. Financial Goal Tracking
- Create and manage personalised financial goals.
- Link investments with specific financial goals.
- Monitor projected wealth accumulation.
- Understand how SIP decisions influence progress towards financial targets.

### 4. Wealth Projection and Visualisation
- Interactive charts for projected wealth trajectories.
- Comparison of multiple SIP scenarios.
- Illustrative projections using different return assumptions.
- Visual representation of investment growth over time.

### 5. AI-Powered Financial Co-Pilot
- AI-assisted financial consultations.
- Context-aware responses using relevant investment and goal information.
- Helps users understand the potential trade-offs associated with different SIP decisions.
- Server-side consultation limits for controlled AI usage.

### 6. Authentication and Data Management
- Supabase-powered authentication.
- Email verification and password recovery.
- Persistent user-specific investment and goal data.
- Row Level Security (RLS) for database access control.
- Secure management of personal financial records.

## Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| Framework | TanStack Start |
| Build Tool | Vite |
| Server Runtime | Nitro |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| AI Integration | Groq API |
| AI Model | openai/gpt-oss-120b |
| Testing | Vitest |
| Deployment | Vercel |

## Application Architecture

FinLit follows a full-stack architecture integrating the frontend, financial calculation engine, database, and AI services.

**Application workflow:**

1. Users access the platform through a guest session or authenticated account.
2. Investment and financial goal information is loaded into the dashboard.
3. The SIP calculation engine evaluates different contribution scenarios.
4. Projected investment outcomes are generated using configurable return assumptions.
5. Interactive charts communicate the financial implications of each scenario.
6. The AI Co-Pilot uses relevant financial context to provide decision-support insights.
7. Supabase manages persistent user data and authentication.

## Financial Calculation Engine

The SIP simulation engine evaluates different contribution scenarios using monthly compounding.

The engine models the impact of continuing, reducing, skipping, or temporarily suspending SIP contributions while maintaining consistent calculation logic across scenarios.

## Getting Started

### Prerequisites

- Node.js
- npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/namamibansal07/FinLit.git
```

### 2. Navigate to the project directory

```bash
cd FinLit
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Create a `.env.local` file in the project root and configure the following variables:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
GROQ_API_KEY=your_groq_api_key
```

Use your own Supabase and Groq credentials. Never commit private credentials or environment files to version control.

### 5. Run the development server

```bash
npm run dev
```

Open the local development URL displayed in your terminal.

## Testing

FinLit uses Vitest for automated testing.

Run the test suite using:

```bash
npx vitest run
```

The tests cover SIP calculation logic, scenario modelling, and related application functionality.

## Security

- Supabase Row Level Security protects user-specific database records.
- AI API credentials are handled through server-side environment variables.
- Authentication is managed through Supabase Auth.
- User-specific investment and financial goal records are protected through access policies.
- AI consultation limits are enforced server-side.

## Future Scope

Potential areas for further development include:

- Integration with live mutual fund and market data.
- Expanded portfolio analytics.
- More advanced investment scenario modelling.
- Additional financial planning tools.
- Enhanced personalisation of AI-generated insights.

## Disclaimer

FinLit is an educational financial decision-support platform. All investment projections are illustrative and depend on assumed rates of return. Actual market performance may differ significantly from projected outcomes.

FinLit does not guarantee investment returns or provide regulated investment advice.

## Project Information

**Project:** FinLit  
**Domain:** Financial Technology, Investment Simulation, Artificial Intelligence  
**Deployment:** https://finlit-blond.vercel.app

Developed as an independent project exploring the intersection of financial literacy, investment analytics, and artificial intelligence.
