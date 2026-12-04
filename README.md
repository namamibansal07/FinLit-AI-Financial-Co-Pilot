# Steady Sip Compass

Build a 3-screen interactive React application using Tailwind CSS for a fintech platform called "FinLit Ventures". The app must simulate an "AI Financial Co-Pilot" that intervenes when a user tries to pause a mutual fund Systematic Investment Plan (SIP) during market volatility. Use a clean, modern aesthetic with a white background, slate-gray text, and trust-inspiring blues.

Implement React state to seamlessly transition between the following three views:

Screen 1: The Portfolio Dashboard (Baseline)
* Layout: A clean dashboard header titled "My Investments".
* Main Card: Display an active mutual fund investment (e.g., "HDFC Top 100 Direct - Growth").
* Metrics: Show Current Value (₹4,50,000), Invested Amount (₹3,80,000), and Monthly SIP (₹10,000) using a grid layout.
* Action Area: A clear "Manage SIP" section with a prominent, visually distinct button labeled "Pause SIP". Clicking this button changes the state to Screen 2.

Screen 2: The AI Intervention (Regret Simulator)
* Layout: Render this as a focus-grabbing modal overlay or a full-screen takeover.
* Warning Banner: A soft amber background with an alert icon stating: "Wait! Market volatility is high. Let's look at history before you decide."
* Visual Element (The Simulator): Create a stylized, simplified line chart (using standard CSS/SVG layout or Recharts) comparing two lines over a 3-year period simulating the 2020 Covid drawdown. 
  * Green Line (Continuous SIP): Shows a dip followed by a massive upward recovery. 
  * Red Line (Paused SIP): Shows the dip but flattens out, missing the recovery compounding.
* Key Metric Display: Bold text reading, "By pausing a ₹10,000 SIP for 6 months in 2020, you would have missed out on ₹2.1 Lakhs in compounding gains."
* Decision Buttons: 
  * Primary Button (Prominent, Green): "Keep SIP Active (Recommended)" - routes to Screen 3 (Success).
  * Secondary Button (Muted, gray outline): "I understand the risks, Pause SIP" - routes to Screen 3 (Paused).

Screen 3: The Resolution
* If the user chose 'Keep SIP Active': Show a celebratory, positive screen with a green checkmark icon. Text: "Smart choice! You are staying on track with your financial goals." Include a "Return to Dashboard" button to reset state.
* If the user chose 'Pause SIP': Show a neutral, administrative screen. Text: "SIP Paused for 6 months. We will notify you before it resumes." Include a "Return to Dashboard" button to reset state.

Technical Requirements:
* Ensure smooth state transitions.
* Use Lucide React icons for visual polish (e.g., trending-up, alert-triangle, check-circle).
* Make the layout fully responsive (mobile-first design).

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/ce592502-16a8-4f23-95d9-fbe83497751d).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
