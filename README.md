# Tokenlight

<img width="2172" height="724" alt="image" src="https://github.com/user-attachments/assets/34851b27-8ebf-41ce-933f-3bc73132867b" />
<img width="1728" alt="Tokenlight Dashboard" src="https://github.com/user-attachments/assets/b21a7691-1377-497c-ab7c-86d2731d8064" />

### A personal macOS app for viewing OpenAI/Codex, Anthropic/Claude Code, Cursor, ElevenLabs, Ollama Cloud and Devin usage. Source and scaffold are retained until human acceptance.

## Rebuild

Requires macOS on Apple silicon, Node 24 or later, npm, and the standard macOS command-line build tools. Extract the rebuild archive into a local, non-synced folder before building. Runtime does not need Node/npm or a development server.

```
npm ci --no-audit --no-fund
npm run check
npm test
npm run build
```

The build uses the pinned Electron and icon-renderer versions in package-lock.json and invokes the installed Electron package’s idempotent runtime installer. A fresh npm ci is sufficient; no prior Electron launch or separate manual download is required. A Codex native helper and its receipt live in vendor/; the build discovers the local official Codex CLI only when that helper has not yet been prepared. Source archives retain the helper so later rebuilds do not depend on the installed Codex version.

<img width="283" height="205" alt="image" src="https://github.com/user-attachments/assets/2e487e1b-7f50-4b54-8d7d-3a3a3a283081" />

## Run

```
npm start
```

On macOS, the Tokenlight menu bar icon offers **Open Dashboard** and **Quit Tokenlight**. Closing the last window keeps monitoring running; Open Dashboard restores the main window or creates it again. Separate Dashboard windows remain independent. Use Quit Tokenlight or Command-Q to exit the app completely.

The native app defaults to ~/secrets.env when it exists. Choose another file in Connections, or save individual keys with macOS secure storage. No secret values are copied from a secrets file into the app’s configuration or build. Supported names: OPENAI_ADMIN_KEY (or OPENAI_ADMIN_API_KEY or OPEN_AI_ADMIN_KEY), ANTHROPIC_ADMIN_KEY (or ANTHROPIC_ADMIN_API_KEY), ELEVENLABS_API_KEY, OLLAMA_CLOUD_API_KEY, DEVIN_API_KEY. Ordinary API keys are detected as fallback credentials but may lack usage permissions. DEVIN_ORG_ID is optional and stays in the secrets file. Quota rings can use a Devin website sign-in from the Devin details button. That login is saved beside the Devin key and sent only to Devin’s usage page. DEVIN_QUOTA_SESSION remains available in the secrets file for the same login.

Codex uses its account RPC read methods. Cursor reads the local desktop session in memory and retrieves account-wide dashboard usage; this personal interface is not the public team API. Claude Code requires a real subscription login; Connect reads its local session. Where available, Claude tokens come from local Code logs and exclude other devices and remote sessions. Account allowance windows are reported separately. No adapter creates model requests or changes billing settings.

For an isolated sample-data preview, use TOKENLIGHT_PROFILE=/absolute/owned/test-directory TOKENLIGHT_DEMO=1 npm start. The sample banner remains visible and live provider reads are disabled. Sample data is not live integration evidence.

## Evidence and permissions

Project evidence lives in .codex/output/. Live probes save shapes and status codes only, excluding raw responses, credentials and account identifiers. QA uses task-owned data directories. Personal client sessions and shared settings are read, never rewritten by the monitor.

<img width="584" height="381" alt="image" src="https://github.com/user-attachments/assets/50eea375-1538-45a2-965f-b25243c9db40" />

Initial and final QA passes, human testing, independent review, TLC and acceptance are distinct stages. Do not remove sources or evidence before acceptance. Do not publish this personal build or add hosted authentication without reviewing provider requirements.


## Appearance and compact layouts

Choose Auto, Dark, or Light from the toolbar or View → Appearance. Auto follows macOS appearance without changing the system setting. The choice persists across launches. The layout supports narrow portrait and short landscape windows, with independent scrolling inside source-detail sheets. The minimum window size is 260×180; this is still a macOS app, not an iOS or Android build.

For repeatable isolated layout checks, combine a task-owned TOKENLIGHT_PROFILE with TOKENLIGHT_DEMO=1 and TOKENLIGHT_WINDOW_SIZE=390x740 or 740x390. No layout override changes the default user profile.

## Restored development repository

This repository restores the verified Tokenlight 0.2.0 source. The bundled Codex helper is stored with Git LFS. Install Git LFS and run `git lfs pull` after cloning before building. Use the pinned dependencies and build commands above. Personal credentials, app data, generated builds and the local Beads database are excluded from Git.

Mac App Store feasibility is tracked locally in Beads as `tokenlight-fua`. All seven integrations are required; the investigation must establish provider-approved access and Apple App Sandbox compatibility before proposing release changes.

<img width="1728" alt="Tokenlight Instruments" src="https://github.com/user-attachments/assets/92757d9b-9783-43d9-ad82-55a1c38218f4" />

## Ollama Cloud

Ollama Cloud is the seventh source. Set OLLAMA_CLOUD_API_KEY (or OLLAMA_API_KEY) in your secrets file, or save a key in Connections. It reads only the official usage and balance APIs. Calendar-month token totals combine available daily buckets with previously retained days; incomplete coverage is labeled. Included credits follow the provider billing period and purchased credits are separate. Legacy plans may provide request counts and session/weekly limits without token totals.

## Cursor shown as Grok Build

Cursor now ships as Grok Build, so Tokenlight labels the source Grok Build by default: cards, groups, dashboard choices, notifications and connection messages. Turn off **View → Show Cursor as Grok Build** to restore the Cursor name; the change applies right away and is saved for next launch. Only display text changes. The `cursor` source id, saved settings, cached readings, the dashboard endpoint and Cursor's local session files keep their original names.

## Cursor allowance pools

Cursor cards show Grok / Composer and Third-party models as independent billing-cycle allowances when the dashboard reports them. Percentages come directly from `autoPercentUsed` and `apiPercentUsed`, without combining them or inferring limits from model names. The calendar-month token total remains separate. Older summaries exposing only `totalPercentUsed` retain the generic billing-cycle indicator; missing pool values are never inferred as zero. This personal dashboard interface is subject to change.

## Credits and Fable (0.3.1)

Balances are independent of token totals and allowance percentages. Codex shows its reported current credit balance and available allowance-reset passes; Tokenlight never redeems a reset. ElevenLabs shows credits remaining in the current subscription cycle. Ollama shows included and purchased credit balances separately.

Claude Code shows session, overall weekly, and Fable weekly allowances, plus Fable allowance value remaining. The current personal feed uses a private codename for the dollar-denominated Fable meter; Jared confirmed its provider UI label on October 31, 2026. This mapping requires the full dollar-allowance shape and may change with the provider interface. Fable allowance value is not billed cost and overlaps the overall usage limits. When the connection instead reports an included Fable weekly limit, Tokenlight shows that share of the weekly plan. Extra usage that is switched off, with spend still under its monthly cap, is not labeled as a reached paid cap.

While Tokenlight is running, including from the menu bar, it can show a Mac notification when a limit it previously saw at 100%, or a paid cap that was actually reached, later reads as open. The first reading of a source is remembered quietly. Sample data does not notify. View → Relief notes turns those notifications off without forgetting which limits were full. A Codex reset pass is not announced.

Usage alerts are the early warning. When a limit passes a threshold you choose under View → Usage alert thresholds (80% and 95% used by default; 50%, 75%, and 90% are also offered), Tokenlight shows one Mac notification. Each threshold is announced at most once per reset period. A threshold is armed again after the provider's reported reset passes, or once the reading falls at least 5 points below it, so a limit hovering at 80% stays quiet. Only the binding limit is checked, which is the one with the least left among those that gate the whole source; each model lane, such as Fable, is checked on its own. A blank or unreported reading never alerts, the first reading of a source is remembered quietly, and sample data does not notify. View → Usage alerts turns them off; levels are still tracked, so turning alerts back on does not replay old crossings. Thresholds apply to every source.

<img width="1728" alt="image" src="https://github.com/user-attachments/assets/5b67c31d-0348-4c53-8263-adde90b0270e" />

Paid Claude usage and its monthly cap use the provider's explicit currency precision. A prepaid balance is shown only when the connection reports it; an absent balance is labeled unreported. These figures cover the current account period even when a historical activity month is selected. Claude subscription credits and Claude API billing are separate.

The Anthropic API card reads model costs through the Analytics cost endpoint and distinguishes Fable from other models in details. API costs are after discounts and before credits, not net card charges. If cost access fails, token reporting continues with an explicit cost warning. OpenAI API, Anthropic API and Cursor connections do not currently expose prepaid balances through these adapters; no balance is inferred from a spending cap or token count.


## Devin

Devin is one source with two faces. Set DEVIN_API_KEY in your secrets file, or save a key in Connections. The key must start with cog_ (a personal access token or service key). An older key that starts with apk_ cannot read usage. One key reads one organization. An Enterprise key uses official daily Agent Compute Unit history. A personal, Pro, Max or Teams key that is refused that history uses each session’s own ACU, counted once on the Pacific day the session started. Teams on-demand dollars stay separate from the ACU total.

Daily and weekly quota remaining come from Devin’s usage page when that page accepts the official key. If the key is refused or that page is missing, choose Sign in for quota rings in the Devin details. Tokenlight opens Devin, keeps that website login on this Mac, and sends it only to Devin. A failed quota read leaves the allowance blank and keeps the ACU number. Accounts shows Devin after that sign-in. API usage shows Devin after the key is saved. Overview keeps both readings on the one card. If the key can see several organizations, set DEVIN_ORG_ID in the secrets file instead of combining them.

## Provider identity and Mini dashboard (0.4.0)

OpenAI/Codex share teal, Anthropic/Claude share terracotta, Cursor is violet, ElevenLabs blue, Ollama gold and Devin indigo. Original provider marks are bundled for offline use; see [mark provenance](docs/provider-marks.md). The colors continue through cards, connections, detail sheets and mini rows in both appearances.

Resize the window to choose the layout automatically. Desktop windows use an aligned provider ledger with monthly totals, current allowance bars and credits, plus a daily source chart and model mileage. Shorter or narrower windows pack readings into tiles or compact rows. Below 360 pixels wide, at short heights, or in small windows, Mini uses a compact list with the same Overview, Accounts, API usage and Insights filters. The manual Mini/Full button is removed. View → Mini dashboard (⌘⇧M) remains an optional window-size preset. At the 260×180 minimum all eight rows fit; source detail sheets can scroll.

<img width="841" alt="thin Tokenlight" src="https://github.com/user-attachments/assets/166cb09b-a4a4-4163-938f-e97587640690" />

Mini's left metric is selected-month activity when reported, otherwise a current allowance percentage. `~` marks incomplete history. Its right metric is the first reported credit balance or allowance value, or explicitly labeled API cost. Hover or open a row for its meaning; other balances, reset passes, Cursor pools and Fable detail remain in the source sheet. A dash means unreported, not zero. Current allowances and balances remain current when viewing a historical month. Refresh, connections and color mode remain accessible in mini.

## Spending and ultrawide layouts (0.5.0)

The **Insights** tab shows known monthly costs separately from reported or estimated usage value, plus recorded activity rankings, the most-used model and optional account age. In a source sheet, enter a monthly plan fee, a one-month metered-cost override or the actual account start date. These records stay local and never change billing. Unknown sources remain visibly excluded; provider costs are before account credits and tax.

Panoramic windows use a horizontal instrument rail when there is room. Other window shapes use an adaptive grid or compact rows before any source is clipped. Extra summary metrics appear only when space allows; the full breakdown remains in Insights. Inspect [spending definitions and pricing provenance](docs/spending-and-insights.md) for scope, exclusions, estimates and known data limits.

0.5.2 replaces stretched desktop tiles with a shared console, retaining adaptive tiles/rows at smaller sizes and all eight Mini rows. The approved Signal T logo and app icon ship together. See [desktop behavior](docs/desktop-dashboard.md).
Snapshot export stays available in the toolbar at every size.
