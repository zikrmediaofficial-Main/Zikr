# Branch sweep, 13 December 2026

Every branch deleted tonight is recorded here with its tip SHA before it was deleted, so a deletion is a lookup away from being undone: `git branch <name> <sha>` restores it locally and `git push origin <name>` restores it on the remote.

Main at the time of the sweep: `e778eaea7237396cd33967287a48a7540d0b0684`.

## Deleted: already contained in main (131)

None of these carries a commit that main does not already have, so deleting it removes a name and nothing else. No branch with an open pull request is in this list.

| branch | tip SHA |
| --- | --- |
| `chore/admin-text-sweep` | `49eb1f7785f962a353dbc993e8c7f3e26359b8c1` |
| `chore/extract-before-deploy` | `e14ed94889765e856ee1a048af88566db41a644c` |
| `chore/route-cost-declarations` | `697d9a5464a949744f494ac9b1bf716cd6168888` |
| `ci/apply-fold-trigger-migration` | `254c2ffe06a76fd80724cdb8b879553522474e86` |
| `ci/contrast-local-reference` | `a41ecaea1a7677b0a56e6b77ff43d1554ef16d12` |
| `ci/contrast-unmeasured-verdict` | `8be6f384cd94ba65d6f69f3a0dc53513f1f466c7` |
| `ci/corpus-apply-lists-the-widen-migration` | `96872bd2df9b5b791b7b1ebc88348e4d2d909582` |
| `ci/post-deploy-search-check` | `502e3bf876a5f05af381afc0b5598627d8d2fbdd` |
| `ci/prerender-cache-diagnostic` | `758fdd3445f3d2e2046f3f57769bfeb55c40be8b` |
| `ci/push-lane-name` | `f04a6f9e1e6bd691dfc19795ff6c4550e17a536b` |
| `ci/site-health-monitor` | `c283cecb90655fd2d49574dedeab57bc32d5150c` |
| `ci/workers-quota-issue-delivery` | `8f6a29861ac5198d8ed47f238aa5f3c5abb0734a` |
| `content/prophets-corpus` | `913376cd1c25d788253ec847f7249b3cfe364907` |
| `content/prophets-delta3` | `1f86a49c27f48565035a4fcd021fc23da0d5870c` |
| `corpus/prophets-narrative` | `cc1c540b0ae72bfdd931de513a9ed37cabe9b29f` |
| `covers/shelf` | `d9bda931feff519788da2149eea760c67b57800d` |
| `css/body-overflow-clip` | `e444fcac4dc474b2b181e58f58b19763d9db1bbc` |
| `db/prophets-corpus-full` | `260446bc8f61646f05cfe65c7342a945dcdbe964` |
| `db/prophets-corpus-regen` | `36d195a06b9e39d345e4682ab1e3caaf61151524` |
| `db/quran-ayahs-searchable-normalized-mapped` | `f95ff6c5ba6e1aec3e201e4c39eb6ee0d8d00821` |
| `db/settings-one-owner` | `b81c0d5e99e5c858b12086b85ad7c50b4715b146` |
| `dependabot/npm_and_yarn/tailwind-merge-3.7.3` | `f9feb588c4576107ec8c0d9f839aa288b8e66c60` |
| `docs/audit-batch-1-branch-state` | `5d37ea437eca869bb956ed9ade478f44b61d705f` |
| `docs/db-inventory-step` | `5d73a1a784f9c8c274c0cb451536b15411699b66` |
| `docs/db-workflow-project-ref` | `eb22cb48a8fcec487b449c4896d47714f74aa10c` |
| `docs/deploy-pipeline-refused-record` | `89fe0504380eecda15a53bc179eb0f751a6ad35a` |
| `docs/dev-hostname-trap` | `7f171b76700d6ed22ac1cb3461d92b3ced75abbe` |
| `docs/merge-procedure-rule` | `4bbf474419657db3b343f24ae04fc2681a83c302` |
| `docs/section-landing-freshness` | `175ffde31c58e5a923b921e75a627ad6e091ead8` |
| `feat/admin-secret-store` | `071f5d1540c7415f35e7c16347f53910d7b38a14` |
| `feat/battles-hunayn` | `483d8d412ce99e3cb723ac37971dc259e7bdbd0a` |
| `feat/i18n-companion-stories-english` | `042368a2c73436348aa6089b34210d15c6077684` |
| `feat/i18n-companions-english` | `2a2a46eab9c70c048b9d6c2dcf9c76d31fd83b70` |
| `feat/i18n-conquest-events-english` | `cd69d6af44a158c70c4f888c59a3ab058142baf9` |
| `feat/i18n-conquests-english` | `e87c2e942c1fe9ff8c039825dabc3c2af94fecdb` |
| `feat/i18n-prophet-bios-english` | `73631fa8b74e80c4f91e47d9472ba7d2567f7433` |
| `feat/i18n-prophet-quran-sections-en` | `33012148714185e6ab0e4eb89caa8316ece36e71` |
| `feat/i18n-seerah-english` | `2162e2d376ea3c9cb04c1f17abe2afbda6ca24c2` |
| `feat/library-summaries` | `17021ed2b8b1e8fb0691771220753680dbb33681` |
| `feat/quran-credit-endcard` | `09043e0b7070565ab0287cdba700f94bae33c8df` |
| `feat/seerah-before-the-call-english` | `610c1f3c3eabb91fe95a1513acccd94812931882` |
| `feat/seerah-revelation-english` | `59cf6955c91311aab44f5ed7c751af636f958feb` |
| `feat/seerah-sections-english` | `42330701d303dce9ff6abfb56181016eefca651e` |
| `feat/tiyar-content-and-rhythm` | `718917cb36d1738ea3d407afad16ddc9258b0fcd` |
| `feat/tiyar-feed` | `cfae5468b0fba81d1895833e7bbae86add3906b9` |
| `feat/video-caption-gate` | `84cc4ac7e1ed4ffd68d17facb2da4507425621fb` |
| `fix/adhkar-counter-and-note` | `a635616a1cf01a830f26a93c4533b960948540df` |
| `fix/admin-secret-sync-parity` | `b1c4c2c78a9a2387835dedba9b57e323524650af` |
| `fix/adsense-placeholder-scan` | `1814ba1a16986f2e84700257f74e1bc623c8c49d` |
| `fix/arabic-hamza-fold` | `ca791a82549268714e654231bf88f0ff309f887a` |
| `fix/arabic-mark-range` | `b6e0e8f0abd259db968eec9eb71db380cb197e4f` |
| `fix/article-tags-dual-fold-trigger` | `71317e6a4b4bd00bce008c9c878bbac9cb031c34` |
| `fix/bidi-figures` | `fd0b71d4d867a844a8cdeca3e8dc9884bc9ba793` |
| `fix/catalog-writeback` | `46f1b3bb4c6519736a0c32b347038aea3561c27b` |
| `fix/channel-link-pass` | `a516ca6d40805cbb9c7fd216b7e47b7f3b80ec9e` |
| `fix/chunk-load-recovery` | `9cd9d347c9f0872d465e3fd49fdf4a66c617f0e7` |
| `fix/chunk-recovery-capture` | `b899c9a708a1f5a984287ecee8368e7ba2fb42ad` |
| `fix/companion-duplicate-bilal` | `a43c6b323afcb8cf434e6d4c2da7628bb7559157` |
| `fix/companion-empty-state-pose` | `a9e588f686bd1d1d9eb34f46365abc63294f2e32` |
| `fix/companion-summary-provenance` | `63773912784c2bf5370373a220d0b5d02fb2f493` |
| `fix/contrast-unique-keys` | `6fc50d64048411410918b0f4d6a7aaf3a1db10cb` |
| `fix/detail-hero-gold-contrast` | `53b32f37b124be90ad82f172803b4694c9cadee5` |
| `fix/duas-transmitted` | `efae89533ed77f0bf2594b434c369eeb5310e98b` |
| `fix/en-prayer-times` | `198622074d517c8bee5ad7119df5fc99ec3721fc` |
| `fix/english-body-pending` | `19b3038082633dc949b8d59579959fe8853ebb52` |
| `fix/english-signin-locale` | `8a0dc87c8971cfcf075cfa4176ec7a24ba6b126a` |
| `fix/game-number-locale` | `a29b1934be4a621a07e7cef5c80d95f7920d1dae` |
| `fix/hadith-published-is-true` | `5a27ce40a7fa1b5d3348fcce1655411c49f0b865` |
| `fix/home-no-prefetch-of-gated` | `671691ac3df23c4c48f125a9fbf71e315b055a53` |
| `fix/kids-chain-sticky` | `e444fcac4dc474b2b181e58f58b19763d9db1bbc` |
| `fix/kids-chain-sticky-4` | `259cd0bd50309b07640e529fc322144544068ba4` |
| `fix/kids-content-load-guard` | `51e44c6906e8aae8641ed9c62e293178669b44af` |
| `fix/kids-detail-and-home-titles` | `fd5cd283e0fa160d499f2f255ac1ea2359e4ed21` |
| `fix/kids-game-category-chip` | `53a4f0b34e4edb791669d0728ff9141e5fafb764` |
| `fix/kids-games-digits` | `fd812604bb06261a603622f8a56a32b8fa6ce9a5` |
| `fix/kids-page-paint-first` | `198d85f60b8a39487ceb7922d4ccad814b6ed2c5` |
| `fix/last-page-holds` | `a1d9240a6837d66c6c99928e6a20803877cdd53a` |
| `fix/mask-ci-bypass-credential` | `c640f0768266b5b1a7e857926576bc10f12507af` |
| `fix/media-badge-scrim` | `a77d53d3242639ad49311f7e1007c0f162044c33` |
| `fix/no-body-overflow-durable` | `04e15c630ae9729e7612ae98ed1e2005acb90d5f` |
| `fix/offline-library-panel` | `1218aa0a668d28035bfdf594898bd4713817ea72` |
| `fix/prerender-manifest-timeless` | `2fabf0cb2a2cf48943033af32fda0b4769561e6e` |
| `fix/prerender-revalidate-in-meta` | `4bc140b6835840eefd746fd3e95a0881e5bd1ca4` |
| `fix/preview-contrast-paths` | `4c0ed1d25393d88c1b522b40b460200d5379f6a3` |
| `fix/probe-sample-point` | `def128d05a1ed65b866bd524480c0cb82a250ce3` |
| `fix/prophets-audit-followup` | `27d0193336ca994466199fc7041dac30c3de717b` |
| `fix/prophets-corpus-140` | `9e1bffd82a20ddc42914ef81d498b377d2a634fd` |
| `fix/prophets-en-fallback` | `1b77cd90570b110f6b25d6b1836297393e55e5a1` |
| `fix/prophets-narrative` | `fbcec5592a64f498b35ea68eb1419614c4742293` |
| `fix/publish-mushaf-static-assets` | `23d730fccfcdb2d17f8dc717b5bac101bbb2f5f2` |
| `fix/publish-stall-alarm` | `1044697a931409b8624fb77e3973113eeb892aea` |
| `fix/published-log-preview-onto-main` | `7d8c0c6bb3ed1f7e22dd0b3f3236057db074fa73` |
| `fix/publisher-test-alarm-log` | `1a216de44cbf494ce246994a069a4f58ec21cf9d` |
| `fix/queue-counts-fit` | `a526f474508d58dbada610075fed43363531435a` |
| `fix/queue-qa-agreement` | `b19098c67f585a4d951a2e3cbbe45146cc727cc7` |
| `fix/quran-caption-family` | `5d99f022a722870d6d400bc8a3f14b5feeeb5aa1` |
| `fix/quran-credit-invariant` | `762209205a891559b6f6f89a460193d815320fbd` |
| `fix/quran-credit-reciter` | `7d0d16a45b79c1f6aeb249bd0533a1724ce68a87` |
| `fix/ramadan-reminders-report-device` | `a383f615bf26fe2212d27ea48beba5d025f34b98` |
| `fix/repair-credit-reciter` | `ac6914cb8b88315f29f633f8a6e46d7c66baaca3` |
| `fix/resource-gate-asset-layer` | `74aab260e6d8522ba3cb33e8ce9a98c87991ec4e` |
| `fix/resource-gate-db-receiver` | `79e63dabd5c999dc1e93315f6dd05f93a0d6eb32` |
| `fix/resource-gate-dependency-exception` | `fc28d10e54276cb186779ddeda5389af8f65bc5c` |
| `fix/resource-gate-dev-dependency-weight` | `b1dbab905e80034279f2ba33c4ccfb5bf0ca751d` |
| `fix/resource-gate-dev-flag-carry` | `8c5c924a3928c429ed5ffbd5358819c89b1c7140` |
| `fix/search-grid-column` | `ab16faa592fabe495ffa2bd75ae299b4098ae42f` |
| `fix/search-hadith-cap` | `7165a1681fcd4a2e19544328711c310bf4be7bea` |
| `fix/search-route-drops-corpus` | `42acef37a6f4d7a11627b7513b9ec1f01a954e22` |
| `fix/search-rpc-security-definer` | `366e36e6b3774392f9d8be59f47edc7a27d2ab2f` |
| `fix/search-sample-notice` | `b04f748e99eb3c9b33eac15847a3cc57b90138dc` |
| `fix/serve-logo-and-home-hero-originals` | `de492ee8e74e249b0571cea5a0dd24df5c7f0187` |
| `fix/social-dead-letter` | `77517c8f1c6f8e1ad1df9cd7a27320035366d6b5` |
| `fix/studio-tab-row-one-line` | `67d90604f75c223086732d13d9fd413b586dc8c3` |
| `fix/supabase-request-budget` | `97f94c6455f8ed176e3623b1b73c5e8dc8b86a8b` |
| `fix/tiktok-card-honest-state` | `462081c597f2565379136bf7685f05e283d7ffed` |
| `fix/travel-dua-article` | `754904b1868d92f669617c12688c7bee899b2586` |
| `fix/video-caption-probe` | `aa62cee03e98246fed25cc069c2c10377fe54e17` |
| `fix/video-claim-retry` | `5c303c25db493c90789910e8e0e78594f8d32350` |
| `fix/video-font-families` | `b043cb3b920dd00a9259cabf966c780a8331046e` |
| `fix/youtube-privacy-withdraw-step` | `ed5c470bb19a81168f09b6e653a1ca41e8860226` |
| `home-design` | `9c614d8832ebeeb98fa03bb795ba30987ce97e92` |
| `hotfix/deploy-workflow-duplicate-env` | `26b1d8ba429469b15695f005215ca3ec83f896a8` |
| `kids-games/taxi-3d-pilot` | `03a9b9995114c5b75ee61d756ad0668a1788296e` |
| `main` | `e778eaea7237396cd33967287a48a7540d0b0684` |

**Correction, 14 December 2026.** The row above is wrong and is kept rather than removed, because a record that quietly loses a line is worse than one that explains it. `main` was never deleted and cannot be: the compare API reports the default branch against itself as `ahead_by: 0`, so a mechanical sweep of "branches contained in main" picks it up, and GitHub refuses the delete with `422`. Every deletion in this file was checked against its HTTP status for the same reason - a sweep that trusts its own list would have recorded this as done.
| `net-residue` | `2d892985eaf120eae59133dafaea752edc4d5032` |
| `ops/youtube-list` | `374322d62e4e7e829fb3a09db4419ff7954f629a` |
| `ops/youtube-privacy` | `a9091c8d616ff2154b1e0d8f0784378fbcd2040e` |
| `revert/search-route` | `35efc403c989356cfbbd1edd161a68567b1dbc2d` |
| `taxi/pickup-and-consequences` | `28331dbbcf2addf21e289b0d1228b521bd81abcf` |
| `test/two-accounts-strict-steps` | `aad2e401dc95d755f175298f8c36e9fa051d3af0` |
| `tiyar/feed-pages` | `40facb45912311ffd8c0f8ed7374f1d9501ed8d7` |

## Deleted: superseded by work already on main (6)

Each of these carries commits main does not, and each is still superseded: main does the same thing by another route, verified against the thing itself rather than against the branch subject.

| branch | tip SHA | superseded by |
| --- | --- | --- |
| `home-rebuild` | `208cb70c87b0a6a2648f6cafae2cbd81802e61e2` | 795b5dc0, the homepage rebuilt in the approved order |
| `fix/locale-links` | `7959b54a7fc6f86a850bca81e821d2623fcef3a7` | main's gate runs the locale link check and passes |
| `fix/en-auth-routes` | `a77506cebf11c0fbcc04baf36b6304be9529bc81` | src/app/en/auth exists on main |
| `feat/i18n-radio-english` | `951ed399e139527211df775f8e130fd641542c58` | src/app/en/radio exists on main |
| `fix/en-kids-chrome` | `f515da5eb94d6f732dfbff382f32d0292a765172` | 13 files under src/app/en/kids on main |
| `feat/tiktok-webhook` | `ef0af7f45eea2a209896d64098bb3a2c3800e6d0` | the TikTok webhook routes are on main |

## Deleted: superseded by a measured decision (1)

| branch | tip SHA | superseded by |
| --- | --- | --- |
| `fix/kids-hero-on-dark` | `30437ea41c95f0d60da703c856f4014cbf8016eb` | main removes `on-dark` from the same hero section with a measurement behind it: cream on cream at 1.06:1 at 390px. This branch adds `on-dark` back, and brings no measurement of its own, so it undoes a measured contrast fix. The design question underneath it, whether the kids hero should be a dark panel or paper, belongs to the kids games overhaul where the whole page is being looked at, not to a branch that predates it. Recorded here so the idea survives the branch. |


## Deleted: verifier branches whose script main already has (43)

Re-read on 14 December 2026 against main `8ca1d758389e3be7f9c921d4279b7bc681710410`. Each of these branches changes files under
`scripts/`, and **every file it adds already exists on main** - so the check it carries is on main
by another route, and the branch is a name. The rule was applied per file, not per branch subject.

| branch | tip SHA |
| --- | --- |
| `chore/actions-spend` | `4039732b0024821ca9aa0dabff928f6e6fa7ed39` |
| `chore/no-paid-model-in-planning` | `d38f6cf605c61f31e8f419e9470ffa528248f2cc` |
| `chore/retire-hf-provider-rows` | `8fc61a7890871f6bb4cbdbfc03914b4e99b9172e` |
| `ci/checks-on-canonical-host` | `d1667bbf13fd59daff3c9be365cb01c3dee0858d` |
| `ci/preview-contrast` | `9ad2acde4f62d879c32d1980f703bcdb4c50924f` |
| `contrast-instrument-ink` | `05e95ab82755ff49b3e5b9e917f82e64918f0343` |
| `cost-estimate` | `a6210644068d8c8fe87d16f7d66556b9e0c998ae` |
| `deploy/gate-unmeasured-not-fatal` | `5db1a0bab9cc0ecc98a2b40603f32e41159395bd` |
| `feat/app-native-experience` | `53a5261b0ab8a2cb5d11fb6a8de7ba4077aefe71` |
| `feat/daily-target-50` | `6659bf169e7a68143dc8f0207fba6c354938c7f9` |
| `feat/quran-coverage-selection` | `92b1bd4d39264767b880b530dd52c63f15df714d` |
| `feat/studio-family-panels` | `265c4c41c2a10ee51a42db7397f50313c184fb68` |
| `feat/tiktok-admin-surfaces` | `ef0f0a1a11a6d8075ca3a334ec7e5ab8ca2a11ab` |
| `feat/tiktok-oauth` | `2febbcbba0d5c9d797a5974b28b76ba377f20c69` |
| `feat/video-master-retention` | `5418900538c4b79aa5ccadbddbdddadd4a946282` |
| `fix/admin-kids-single-page` | `9e5abc58fad313b4401ffa291458611884fb622e` |
| `fix/atomic-rollback` | `c0029887b3c295a61771467271b144ed283eb20b` |
| `fix/deploy-public-first` | `3f4a766bed707c0ac01c3bcb1fba8d3598fbb9ee` |
| `fix/en-metadata-never-arabic` | `32b557278618445880aab6d969b822da767ae1df` |
| `fix/en-prophets-no-internal-notes` | `ba0defc13f5e5572ff225472e54a5d529e323aa3` |
| `fix/en-titles` | `5b505a61b76a71e9d0779bee4c87e55cbe1d0816` |
| `fix/home-no-prefetch-of-gated-routes` | `34a882ad05f7d660fbbf1324ba8d1ff2384a0901` |
| `fix/host-guard` | `1ac8891db8474e23b6c924e8d7e3ede9ec1e3590` |
| `fix/kids-hud-contrast` | `84210100e238e5320524c433486d6b2d76c9e60c` |
| `fix/kids-runner-1102` | `d84235364c45dd1e4a9a3298e3026551ff6d6231` |
| `fix/publish-description-single-link` | `69f58a784bdf5cdf20ee00b7ac4b9eba72ac7651` |
| `fix/quran-caption-marks` | `db82a843ee1b78020f8160673274d18ca0ef9d6c` |
| `fix/retired-surah-307` | `426a58df9aaf204364d01777e1c2bb11b2c4be6b` |
| `fix/sections-hero-on-dark` | `4b1586a73cb4c54492efcb22ba1e6caa90b470d8` |
| `fix/tiktok-domain-verification` | `972835accd38b7903a0534dd9519d9cd59050535` |
| `fix/video-lease-fence-used-row` | `319ed1e775ad04c4959fdca2d2fbd5e1206c2138` |
| `fix/videos-listing-thumbnails` | `97269373b24ba496b6494b6ebc92b872563166f4` |
| `fix/videos-mark-removed-youtube` | `c7f58e26f41085b9b4920f254563b2cdde9f4f14` |
| `fix/written-post-target-connection` | `0508ab7100b194c0da9a8d73df926d671536e67b` |
| `perf/videos-cacheable-reads` | `58f7b96a8be50eb89148d0a33a0bd43ac60e129a` |
| `perf/videos-deferred-sync` | `2a9105682791f3e87d5cdaf70e9dd4379b6dbe15` |
| `ramadan-section` | `f85f830c576d592229e2c09252e8da9336e93c8d` |
| `release/tonight-batch` | `31c70481cea5061b8aef9aa4e1ccb7c61dea777d` |
| `request-class` | `bb07181362b3bee4f7b305cb083310065e06814d` |
| `static-batch` | `79bccc13af4859177c6949b2658250aba2e3099d` |
| `sweep-axe` | `4955824c2b687e1ca6a79dedf9d4e4690ce3b14c` |
| `test/live-chrome-guard` | `54f275cb504da283873cfdf50b6062254b1b8af6` |
| `youtube-covers` | `ff9763bb7ba182612523822b360a373abfc53e35` |
