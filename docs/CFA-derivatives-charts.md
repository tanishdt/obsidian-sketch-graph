# CFA Level I derivatives chart coverage

SketchGraph 1.14.0 adds 70 original, native editable example diagrams. The coverage was checked against the 2027 CFA Program Level I, Volume 7 (Derivatives), and Kaplan SchweserNotes 2027 Level I, Book 3 (Fixed Income and Derivatives), ISBN 978-1-0788-5645-4. The diagrams use independent example values and original layout, not copied textbook images or text.

| Concepts | CFA Institute 2027 Volume 7 (printed pages; PDF pages +8) | SchweserNotes Book 3 (printed pages; PDF pages +8) |
| --- | --- | --- |
| Forward buyer/seller and option payoffs; futures settlement, swaps, CDS | LM2, pp. 27–48, exhibits 1–13 | Reading 71, pp. 197–204, figures 71.1–71.2 (call/put profit and loss) |
| Credit exposure | LM3, counterparty credit risk, exhibit 2 | Reading 72, pp. 209–214 |
| Replication, asset + short forward, carry, FX parity | LM4, pp. 83–95, exhibits 3–10 | Reading 73, pp. 217–223 |
| Forward price vs value and FRAs | LM5, exhibits 1–9, including p. 124 FRA mechanics | Reading 74, pp. 225–231, figures 74.1 and 74.3 |
| Futures price and settlement, interest rate futures, FRA convexity | LM6, exhibits 1–6, including p. 147 convexity bias | Reading 75, pp. 233–237 |
| Swap/FRA payoff and term structure | LM7, pp. 156–159, exhibits 1–3 | Reading 76, pp. 239–243 |
| Moneyness, exercise/time value, bounds and option value sensitivities | LM8, pp. 181–193, exhibits 1–9 | Reading 77, pp. 245–252, figures 77.1–77.3 |
| Put–call and forward parity, corporate equity/debt payoff | LM9, pp. 203–214, exhibits 1–9 | Reading 78, pp. 255–259 |
| One-period underlying/option trees, replication, risk neutrality | LM10, exhibits 1–3, including p. 228 option pricing | Reading 79, pp. 263–269, figures 79.1–79.2 |

The option strategies category is explicitly supplementary. Level I concepts are not a claim that all derivatives strategies are examinable.

## Example conventions

- Expiry stock price S, strike/delivery price K = 100, illustrative option premium = 10. Call buyer profit max(S − K, 0) − 10; put buyer profit max(K − S, 0) − 10. Seller profit is the negative of buyer profit. No premium on the payoff line; no commissions, financing, taxes or contract multiplier.
- Forward/futures buyer payoff S − K; seller K − S. Futures illustrate cumulative daily settlements without financing interest. Margin and settlement paths are hypothetical.
- Cost of carry, FX interest parity, and mark-to-market use explicit sample rates; the forward price convergence path uses changing spot quotes. FRAs illustrate discounted settlement; swaps show net payment with equal payment periods.
- Option value curves use a European no-dividend lognormal/Black–Scholes illustration (not an implication that Black–Scholes calculation is a Level I requirement). With a one-year maturity, 4% continuous rate and 25% volatility, lower bounds reflect the strike's present value. The time-to-maturity plot uses r = 0; the zero-rate case avoids an unconditional assertion about European put time sensitivity.
- Put–call parity uses terminal cash flows; the bond repays K. Equal terminal payoffs imply equal present values under no arbitrage, with consistent assumptions. The forward parity template shows C − P = PV(F₀ − K) for the same maturity.
- Binomial model uses S₀ = 100, up = 120, down = 80, K = 100, risk-free gross return = 1.04, risk-neutral up weighting 0.60. The computed option prices are discounted expected payoffs. The hedge holds delta shares and shorts a call; both terminal states have equal value.
- All diagrams use native graph shapes and text. They remain static examples after insertion and can be edited independently.

No market prices, personal data, or copies of course material are included.
