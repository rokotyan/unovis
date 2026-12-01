# Strict TypeScript migration review

The migration enables the full TypeScript strict check in `@unovis/ts` and makes the production declarations reflect the checked source. This records the fixes and the decisions worth revisiting before release. The rebased branch started at `1f06e4c8` on upstream `287218eb`. TypeScript 5.9.3 reported 1,820 strict diagnostics on the prerequisite commits and 839 after the initial strict fixes. The final series was replayed onto upstream `01880b35` with the updated dependency lockfile.

## Work already on the rebased branch

- The three prerequisite commits consolidate TypeScript on the workspace catalog version, move the applicable projects to bundler resolution, and replace deprecated path configuration. Explicit event-map types avoid emitting computed property names that older TypeScript consumers reject.
- The first strict pass introduced inferred defaulted config keys, corrected stored D3 selections to reflect their actual parent types, and distinguished partial input spacing from computed spacing. It also made `setConfig` optional where resetting to defaults is supported, widened string accessor outputs to reflect existing missing values, and typed text and data helpers to expose nullable results.
- Axis, Sankey, and Crosshair had received initial component passes. Sankey's layout callback and `getSankeyDepth()` expose undefined depth for empty layouts. Crosshair's callback accepts an undefined datum. The final passes below address remaining errors and cases those types exposed.

## Configuration and declarations

- Config updates retain a defined default when the supplied property is `undefined`, including in nested plain objects. Explicit `null`, `false`, `0`, and empty strings still override defaults. This makes the existing resolved-config types agree with runtime behavior. Review this for JS callers that used `undefined` to disable a defined default.
- Sankey `linkSort` has three documented states. An omitted property selects Unovis's default comparator, explicit `undefined` delegates ordering to D3, and `null` keeps input order. Sankey preserves the explicit override and includes it in its resolved type. Line's gap sentinel is also preserved because its default is already `undefined`.
- The original non-strict declaration build erased every inferred default key through `undefined extends T`. A strict production build makes those keys visible to consumers. Verify a consumer against the files emitted into `dist`.
- The existing D3 augmentation reflects nullish attribute and style removal in the core source. The published package retains ordinary D3 selection and transition types.
- Pull requests check both the production source configuration and a small consumer fixture against the actual emitted declarations. The fixture requires a numeric default line width and covers nullable Crosshair, Graph, and Sankey callback arguments.

## Core and shared utilities

- Core data models reflect the possibility of unset data. Array-backed models and renderer code establish their own empty-state guarantees. A container can exist without a component and renders its annotations, sizing, and callbacks in that state.
- Calculated margins contain all four sides. Partial margin inputs default missing sides to zero before positioning.
- A destroyed component keeps its detached DOM node for callers that use its public element, and `isDestroyed()` tracks the lifecycle explicitly. Review this because earlier code cleared `element`, while the D3 selection kept a reference to the detached node.
- Extents describe their two endpoints explicitly and may be empty. Stacked values are always numbers because the helper already supplies zero for missing contributions.
- Nearest-X lookup excludes missing or non-finite coordinates, caches sorted values with their original indices, and calls each accessor once per cache rebuild. Numeric values of zero and values that coerce to a finite timestamp stay eligible. The same lookup serves range neighbors and Crosshair.
- Text and SVG utilities check for missing nodes and unavailable measurements before use. Color helpers distinguish missing colors from valid keys and keep format failures explicit. A color accessor called without an index now receives zero for its typed index argument. Review this if applications deliberately distinguished an absent index.

## Axis, Crosshair, and Sankey

- An Axis without a specified orientation uses the vertical path already implied by the default position. Container-assigned X and Y orientations still control axes within charts. A partial margin remains valid for `getOffset`.
- Crosshair's template and Sankey's layout callback expose cases the earlier signatures omitted. Crosshair can pass an undefined datum and Sankey can pass an undefined depth. Strict consumers with explicitly narrower callbacks need to handle those states. Spot-check the migration examples and decide whether these API corrections belong in the next major release.
- Sankey represents missing link weights as zero and leaves missing fixed node weights to the layout. Programmatic zoom computes pan from the applied scales. A single-axis zoom keeps the scale ratio on the omitted axis exactly one.

## Components

- Line and Area preserve the documented distinction between gaps and configured fallback values. Plotline and Plotband check derived coordinates before building their geometry. Annotation, axis, and heatmap measurements narrow the selected SVG node before reading it.
- Bars and Boxplot skip rows without a position on the X scale. Grouped and stacked widths keep the existing handling of dates and empty series. The Brush and Free Brush callbacks report a cleared selection as undefined as their public types specify, while the underlying D3 brush retains its null sentinel.
- Tooltip checks for its container and position before use and handles non-element entries in event paths. `getContainer()` now exposes the existing undefined result before attachment. Legends and controls defer DOM reads until a node is available.
- Chord, Donut, Nested Donut, Circular Bar, and Radial Bar handle absent totals, paths, endpoints, and hierarchy parents. Geometry continues only when the renderer has the values it needs.
- Scatter and XYLabels skip unusable geometry and keep optional style and color values out of arithmetic. The label color still falls back to automatic contrast. Missing placement measurements use the renderer's normal fallback.
- Timeline skips rows with missing timestamps. Accessors for surviving rows receive their original data indices. Timeline keeps explicit zero-valued arrow endpoints. Treemap accepts empty trees, models a top-level node without a parent, and uses D3's normal unsorted path for an absent comparator.

## Graph

- Graph resolves and validates links before building adjacency. Invalid and self links cannot appear in node adjacency while being absent from the rendered graph. Output links keep their input indices and transfer rendering state by ID.
- Layout results can lack positions, bounds, paths, or selections before setup. The position getters expose optional coordinates until layout. Drawing uses origin fallbacks for unpositioned nodes, zoom starts at one, and standalone render callbacks receive the component's dimensions.
- `shouldDataUpdate` accepts an undefined previous data set on the first call, which reflects the existing runtime behavior. The generated Angular declaration follows that core signature. A strict consumer that explicitly annotates the callback must account for its first call.

## Maps and dependencies

- TopoJSONMap and the Leaflet components require complete, finite coordinate pairs before projection or particle creation. Latitude and longitude zero remain valid. Missing points and links are excluded from geometry and geographic bounds. MapGraph keeps the input link's custom properties after resolving its endpoints.
- Leaflet represents loading, ready, and destroyed states explicitly. Its readiness promise rejects when setup fails or destruction interrupts initialization. Previously some of these paths left the promise pending. External callers awaiting readiness should handle rejection.
- LeafletFlowMap tears down scheduled frames and late renderer setup. An omitted flow list is empty. A valid flow source can still provide a marker when its target is invalid.
- ELK's declaration indexes an optional children array. A workspace patch corrects the declaration at its source. The published Graph types use a structural ELK shape so strict consumers do not load the affected third-party declaration through Unovis. [ELK upstream issue](https://github.com/kieler/elkjs/issues/407)

## Verification

- The production source check, strict consumer declaration fixture, and core bundle-size check pass. The frozen dependency install, complete workspace build, and separate dev build pass. The five framework generators ran, with an Angular Graph input change in the committed output.
- The core suite passes 195 tests. SSR passes 13 tests. The two MCP HTTP transport tests pass with loopback access.
- Chromium and WebKit both pass paired checks of ELK layout, Graph node selection, sparse Crosshair tooltip, and Sankey zoom against the rebased starting commit. All four WebKit screenshot pairs match pixel-for-pixel. In Chromium, the Sankey pair has 71 pixels changed by one RGB level and the other three pairs match exactly.
- Chromium passes all six map readiness tests. World Map and MapFitToPoints before-and-after screenshots match exactly. Clustered Color Map with Shapes differs in one pixel. SVG path counts match and all three examples render without browser errors or invalid path coordinates.
- The six MCP recipe image failures reproduce on the rebased starting commit with the same 0.05% to 0.24% differences from expected images. For each failing fixture, both versions produced byte-identical actual SVGs, actual PNGs, and diff PNGs. The affected fixtures are stacked time area, stacked horizontal bars, bubbles colored by data, project Gantt, weekday/hour heatmap, and daily goals radial bar.
- Repository lint reports the same 15 error diagnostics as the rebased starting commit. The current run reports 388 warnings. The independent shared-package typecheck reports 3,733 diagnostics, down from 4,043. Its unresolved source imports and mixed-framework JSX diagnostics remain outside the core compiler configuration. The previously reported Crosshair callback assignment failures are gone.
