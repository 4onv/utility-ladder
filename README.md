# Utility Ladder

**If the low-pressure steam header goes offline, which duties can still run?** Screen heating and cooling loads against shared utility capacities, both countercurrent temperature differences and the price of delivered energy.

[Open the worksheet](https://4onv.github.io/utility-ladder/) · [Download one offline HTML file](https://github.com/4onv/utility-ladder/releases/latest/download/index.html) · [Synthetic input CSV](synthetic.csv)

![Synthetic outage comparison showing how 450 kW of lost coverage is distributed across three duties](preview.png)

## Try an outage

1. Open the worksheet or save `index.html` and open it locally. No build, account, dependencies, uploads or tracking. The example is synthetic.
2. At 10 K minimum approach the five duties total **1,550 kW**. The feed preheater uses 300 kW of hot water and 150 kW of LP steam. Select either cell to inspect the two countercurrent end gaps.
3. Uncheck **LP steam**. Hot water and HP steam together have 700 kW for 1,000 kW of heating demand. **300 kW is unmet**. The hourly figure covers delivered duty only.
4. Choose **Enable all** and set the approach to **10.1 K**. The product trim cooler now lacks 150 kW. Its chilled water pairing has a 10 K gap at one end, even though the other end has 35 K.
5. Compare the single outages below the matrix. Each starts with all other utilities online. Uncheck several columns for simultaneous outages. Export all pairings or print the current view.

The example's all-online cost in USD/h is (300 × 12 + 450 × 25 + 250 × 43 + 400 × 5 + 150 × 34) / 1000 = **32.70**. Prices here are illustrative.

## Compare two scenarios

Open the first saved scenario or use the synthetic example. Choose **Pin current**, then open another scenario or change utility prices, outages or the minimum approach. The comparison follows the new calculation and the pinned result stays fixed. The pin lasts until you replace it, clear it or refresh the page.

Try disabling LP steam and raising the minimum approach to 10.1 K. Compared with the all-online 10 K example, delivered duty drops by 450 kW. For an equal-coverage comparison, start again at 10 K with all supplies enabled. Pin the example and change HP steam from $43 to $45 per thermal MWh. Hourly cost rises by $0.50 for the same delivery.

Duty names, services, temperatures and demands must match. Row order can change. **Export comparison** exports both cases by duty, with changes measured as current minus pinned. Cost changes appear only when every duty receives the same kW in both cases. This prevents a lower bill caused by unmet demand from appearing as savings. Use the same price basis in both cases. Saved JSON files still contain only the current scenario.

**Changed allocations** shows which utilities took over or lost load, even when the duty total stayed constant. In the combined outage above, look for LP steam marked offline and a chilled water match below the minimum. **Export allocation changes** downloads the changed pairs, signed kW differences and both eligibility statuses. Sum the changes for a duty to reconcile its coverage change. Positive changes mean more delivered heat or cooling.

Matching uses exact duty name, utility name and service. A renamed supply appears as removed and added. A status of *eligible* means the pair meets the temperature and availability checks. Capacity, price or a different equal-cost solution can still change its allocation. Price-only changes without a flow change remain in the duty comparison.

## Save a scenario and reopen it offline

Uncheck **LP steam**, set the minimum approach to **10.1 K**, and select **Product trim / Chilled water**. Choose **Save scenario**. Refresh or open another copy of the worksheet and choose **Open scenario** to load the JSON file. The example returns to 450 kW unmet and the selected cell shows a −0.1 K margin.

The versioned file stores your input table, minimum approach, offline utility names and inspected pair. It includes names, prices and capacities. Treat it as sensitive if it contains private process data. The worksheet recomputes allocations on load. An invalid file leaves the current worksheet in place. Files are limited to 350 kB. Use **Export CSV** for the calculated report.

## Bring your own utility table

Choose **Edit inputs** and paste a spreadsheet range or open a UTF-8 CSV/TSV. Applying inputs brings all utilities online. Refreshing resets the worksheet. Save your scenario first to preserve your changes.

```csv
kind,name,in_C,out_C,kW,USD_MWh
heat,Low,20,40,100,
heat,High,90,110,100,
hot,Steam,120,120,100,15
hot,Warm water,60,60,100,20
```

At 10 K this synthetic case requires moving the cheaper steam from Low to High to serve both loads. The plan costs $3.50/h.

| Kind | Temperature columns, °C | kW | USD_MWh |
| --- | --- | --- | --- |
| heat / cool | Process inlet and outlet | Required thermal duty | Leave blank |
| hot / cold | Utility supply and return | Shared thermal capacity | USD per thermal MWh delivered |

Use ascending temperatures for heat and cold, descending for cool and hot. Equal endpoints represent isothermal service. Temperatures range from −273.1 to 3,000 °C. Capacity and duty range from 0.1 to 1,000,000 kW. Use up to one decimal place for temperatures, kW and the minimum approach (0.1–500 K), and two for prices (0–100,000). Use a common price basis. There is no currency or fuel efficiency conversion.

Include 1–16 duties and 1–12 supplies. Names must be unique ignoring case and start with a letter. Use up to 28 ASCII letters, numbers, spaces, periods, parentheses, underscores or hyphens. Use plain unquoted fields. Files are limited to 50 kB.

Export includes one row per duty–supply pair. Sum **allocated_kW** and **USD_h**. Demand, unmet kW and supply capacity repeat across pairings. Count each duty or utility once for those totals. Blank gaps indicate incompatible services. Offline takes precedence over margin for matching services.

## Method and limits

For each matching service, margin = min(hot inlet − cold outlet, hot outlet − cold inlet) − required approach. A zero margin is eligible. Supply temperature limits and cost are independent inputs.

The solver maximizes covered duty first and minimizes variable cost at that coverage. A bipartite flow graph connects utilities to eligible duties. Only supply arcs have a price. Process them cheapest first, finding augmenting paths through free matches and reverse assignments. A reverse assignment moves a previous allocation without changing the earlier supply's total. This is the successive shortest path method with zero-cost internal arcs. Integer tenths of a kW and cents per MWh give microdollar-per-hour cost increments. Ties may depend on input order.

This is a steady-state screening model. Splitting a duty assumes parallel branches with identical process endpoints and independently available exchangers. Each branch has linear or constant temperature versus transferred heat. Nonlinear profiles may have interior pinch points. The model excludes piping, area, pressure, process heat recovery, startup costs, losses and duty priorities. It cannot authorize operating changes or certify feasibility.

Run `node --test` on Node 22+ to test the embedded engine, including comparison against exhaustive enumeration on 300 small synthetic networks.

[Evidence and alternatives](docs/research-2026-12-13.md) · [MIT license](LICENSE)
