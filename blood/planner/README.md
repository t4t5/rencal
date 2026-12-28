# Planner for Blood

An independent, pure Blood library for civil calendar layouts. Copy this directory into a Blood workspace and add `Dep { name: "planner", caps: [] }` to the consuming package.

- `arrange(blocks, width, threshold)` lays out time-ordered intervals in paint order, nesting events that start at least the threshold after the cluster start. Keep text clear of the trailing overlap.
- `pack(mut blocks)` assigns zero-based columns and group widths to positive half-open intervals sorted by start. Positions can use minutes or pixels.
- `selection(a, b, step)` includes both snapped cells, even for a backwards drag.
- `step(rows, day, selected, delta)` moves an agenda cursor through ordered rows. Use -1 for no selection. Repeated IDs on different days represent multi-day items.
- `week_number(day, sunday)` and `reveal(top, target, rows)` take civil days since the Unix epoch. Pass aligned week starts to reveal.

No file, clock, toolkit or provider dependencies.
