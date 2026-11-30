# ねこのふなあそび（neko-funaasobi）

海戦パズル系（行・列の数字とヒントのマスから、猫の船団を並べる。全 40 面・8 ワールド）。仕様・検証は README.md。全アプリ共通の進め方は C:\claude\CLAUDE.md。

- ヘッダー・シート・ホームは shared-ui（`src/styles/shared/`・`src/ui/shared/` は生成物。直接編集しない）。
- 面は `npm run levels` で作る（`scripts/build-levels.ts` → `src/levels.json`。設計図は `scripts/plan.ts`）。パラメータを変えたら `npm test`（audit）を必ず流す。
- 論理は `src/logic.ts`（実装 A: 手筋の推論 + 深さ優先）、独立の検算は `scripts/audit.ts`（実装 B: マスを順に決める全探索）。
- タッチ判定は純粋関数 `src/ui/touch.ts`。測定は `scripts/touch-sim.ts`（純粋）と `scripts/touch-audit.mjs`（ブラウザ）。
- 保存キーの接頭辞は `funaasobi:`。公開は `npm run deploy`（gh-pages）。
- 絵はすべてコード製の SVG（`src/ui/art.ts`）。画像ファイルは持たない。
