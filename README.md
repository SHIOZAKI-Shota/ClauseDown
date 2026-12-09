<h1 align="center">
  <a href="https://clausedown.app/"><img src="clausedown_logo.svg" width="480" alt="ClauseDown"></a>
</h1>

<p align="center"><b>条文を書き、版を管理するデスクトップアプリ（Windows・macOS）</b></p>

<h3 align="center">
  🌐 <a href="https://clausedown.app/">公式サイト clausedown.app</a>
</h3>

<p align="center">
  <a href="https://clausedown.app/#get"><b>⬇ ダウンロード</b></a>
  &nbsp;·&nbsp;
  <a href="https://clausedown.app/demo/"><b>▶ ブラウザーで試す（デモ）</b></a>
  &nbsp;·&nbsp;
  <a href="docs/manual/README.md"><b>📖 操作マニュアル</b></a>
  &nbsp;·&nbsp;
  <a href="docs/manual/en/README.md">English</a>
</p>

---

ClauseDown は法律案・条例・契約書・規約・規程など、「第○条」と条文を並べる文書を書き、版を管理する Windows・macOS 用のデスクトップアプリです。
士業（弁護士・司法書士・行政書士・社労士など）、企業の法務・人事、議員や法制の担当者など、条文を書く人に向けて作っています。

文書は Markdown で書き、版は Git で記録します。画面では Git の用語を使わないので、Git や VS Code を知らない事務担当者でも、編集・版の保存・改定案・確認依頼・新旧対照表・施行日・納品までを扱えます。

> [!NOTE]
> このアプリは私が業務で使用していた [MPE](https://shd101wyy.github.io/markdown-preview-enhanced) ・スクリプトを・Textlint・Git 等をAIの助けで受肉させたものです、多くの場合 VSCode を使用されたほうが軽量かつ多機能かと思います。

> **[操作マニュアルを読む](docs/manual/README.md)**　画面の画像を使って、文書の作り方から新旧対照表・施行日・納品までの操作を順に説明しています。
>
> **[English manual](docs/manual/en/README.md)**　The app can also be used in English (Settings → Appearance → Language).

![編集画面](docs/manual/images/editor.png)

## できること

- **[条文を書く](docs/manual/README.md#6-条文を書く)**：条・項・号の番号は自動計算されます。条項を足すと後ろの番号を振り直し、条参照（「第2条」）も追いかけます。法令式・契約書式など番号の付け方を選択可能です。英米の契約書・米国と英国の法令・EU の規則・ドイツ・フランス・社内規程（1.1）の書式にも対応し、英文の定義語・つづり・言い回しも確かめます。画面は日本語と英語を切り替えられます。その条を参照している条（参照元）と、その条をどの施行版で制定・改正したか（沿革）も、編集画面で確かめられます。ほかの規程・条例の条も、別名を登録して `[[別名#条]]` と書けば番号で参照でき（別のリポジトリの文書も可）、参照のつながりを関係図で確かめられます。PDF・Word・HTML に書き出せます。

  <a href="docs/manual/README.md#6-条文を書く"><img src="docs/manual/images/feature-editor.png" width="720" alt="条文を書く画面"></a>

- **[版を記録する](docs/manual/README.md#7-版を保存する)**：区切りごとに版を保存し、改定履歴で過去の版を見たり戻したりします。 (git: commit)

  <a href="docs/manual/README.md#7-版を保存する"><img src="docs/manual/images/feature-history.png" width="720" alt="改定履歴"></a>

- **[新旧対照表を作る](docs/manual/README.md#9-新旧対照表を作る)**：2 つの版を条ごとに並べ、変わった文字に下線を引きます。PDF・Word に書き出せます。

  <a href="docs/manual/README.md#9-新旧対照表を作る"><img src="docs/manual/images/feature-compare.png" width="720" alt="新旧対照表"></a>

- **[改定案で書き直す](docs/manual/README.md#10-改定案で書き直し確認を受けて現行版に反映する)**：現行版を変えずに書き直し、確認依頼・承認を経て現行版に反映します。現行版と同じ箇所を変えたときは、重なった箇所を 1 か所ずつ選んで統合します。 (git: branch, pull request, merge)

  <a href="docs/manual/README.md#10-改定案で書き直し確認を受けて現行版に反映する"><img src="docs/manual/images/feature-review.png" width="720" alt="改定案の確認依頼"></a>

- **[施行日と納品を記録する](docs/manual/README.md#11-施行日を記録し納品する)**：版に施行日を付け、条文と新旧対照表を PDF・Word にまとめて納品し、記録を残します。 (git: tag, releases)

  <a href="docs/manual/README.md#11-施行日を記録し納品する"><img src="docs/manual/images/feature-releases.png" width="720" alt="施行日と納品"></a>

- **[課題を管理する](docs/manual/README.md#12-課題を管理する)**：やることを課題として記録し、版や改定案と結び付けます。版のメッセージに `#1`・`Closes #1` と書くか、画面で選びます。課題ごとにコメントで話し合えます。リモートに接続していなくても使え、GitHub・GitLab では Issue そのものになります。 (git: issues)

  <a href="docs/manual/README.md#12-課題を管理する"><img src="docs/manual/images/feature-issues.png" width="720" alt="課題とコメント"></a>

- **[期日・有効期間を管理する](docs/manual/README.md#13-期日有効期間を管理する)**：施行・公布・提出・届出・更新などの日付をタイムラインで管理し、デスクトップに通知します。施行版ごとの有効期間を帯で表し、指定した日に効力のあった版を開けます。iCalendar（.ics）にも書き出せます。

  <a href="docs/manual/README.md#13-期日有効期間を管理する"><img src="docs/manual/images/feature-schedule.png" width="720" alt="すべてのリポジトリの期日・有効期間"></a>

- **[ほかの PC・ほかの人と共有する](docs/manual/README.md#14-ほかの-pcほかの人と共有する)**：GitHub・GitLab（社内の GitLab を含む）と同期します。確認依頼は GitHub のプルリク・GitLab のマージリクエストにもなります。リポジトリの複製・フォークもできます。(git: push, pull)

  <a href="docs/manual/README.md#14-ほかの-pcほかの人と共有する"><img src="docs/manual/images/feature-sync.png" width="720" alt="リモートに送る"></a>

- **[リポジトリをまとめる](docs/manual/README.md#セクションでまとめる)**：「A社_就業規則」「A社_業務委託契約書」のような別のリポジトリを、「A社」などのセクションの見出しの下にまとめて並べます。見た目だけの区切りで、フォルダやリポジトリの中身は変更しません。

  <a href="docs/manual/README.md#セクションでまとめる"><img src="docs/manual/images/repo-sections.png" width="720" alt="リポジトリのセクション"></a>

- **[AI に頼む](docs/manual/README.md#16-ai-に確認や書き直しを頼む)**：リーガルチェックや文言の手直しを、Claude・OpenAI 互換のサービス・Ollama（ローカル の中）などに頼めます。外部の AI（Claude Code など）から MCP でつなぐこともできます。

  <a href="docs/manual/README.md#16-ai-に確認や書き直しを頼む"><img src="docs/manual/images/feature-ai.png" width="720" alt="AI に頼む"></a>

## インストール

> **[公式サイト clausedown.app からダウンロード](https://clausedown.app/#get)**　OS を選んでそのまま入れられます。

<a href="https://apps.microsoft.com/detail/9p69043hf184"><picture><source media="(prefers-color-scheme: dark)" srcset="site/images/store/ja-light.svg" /><img src="site/images/store/ja-dark.svg" alt="Microsoft Store から ClauseDown を取得する" width="161" height="44" /></picture></a>

[公式サイト](https://clausedown.app/#get) か [Releases](https://github.com/SHIOZAKI-Shota/ClauseDown/releases/latest) からダウンロードするか、Microsoft Store か次のコマンドで入れます。Microsoft Store かコマンドで入れたときは、署名がないことによる OS の警告は出ません。

| OS | 方法 | コマンド |
|---|---|---|
| Windows | Microsoft Store | [Microsoft Store から ClauseDown を取得する](https://apps.microsoft.com/detail/9p69043hf184) |
| Windows | PowerShell | `irm https://clausedown.app/install.ps1 \| iex` |
| Windows | winget | `winget install ShiozakiShota.ClauseDown` |
| macOS（Apple シリコン・Intel） | ターミナル | `curl -fsSL https://clausedown.app/install.sh \| sh` |
| macOS（Apple シリコン・Intel） | Homebrew | `brew install --cask shiozaki-shota/tap/clausedown` |

Windows の Git Bash でも、macOS と同じ curl のコマンドで入れられます。新しい版は、アプリの「このソフトについて」から入れられます（[アプリを更新する](docs/manual/README.md#アプリを更新する)）。`winget upgrade ShiozakiShota.ClauseDown`・`brew update && brew upgrade --cask shiozaki-shota/tap/clausedown`、またはインストールのコマンドの再実行でも更新できます。Microsoft Store で入れたときは、Store が更新します。

## 使い方

操作の手順はすべて [操作マニュアル](docs/manual/README.md)

1. [起動と画面の構成](docs/manual/README.md#2-起動と画面の構成)
2. [サンプルリポジトリで試す](docs/manual/README.md#サンプルリポジトリで試す)：設定の「Developer」で「サンプルリポジトリを追加」を押すと、社内規程・契約書・条例と要綱・houritsu の形式の法令の 4 つのリポジトリが、版の履歴・改定案・期日付きでできます
3. [文書を作る](docs/manual/README.md#5-文書を作る)・[条文を書く](docs/manual/README.md#6-条文を書く)：手元の Word 文書（.docx）から始めるときは、[Word 文書から作る](docs/manual/README.md#word-文書から作る)で条文の形に変換したリポジトリを作れます
4. [版を保存する](docs/manual/README.md#7-版を保存する)
5. [新旧対照表を作る](docs/manual/README.md#9-新旧対照表を作る)
6. [改定案で書き直し、確認を受けて現行版に反映する](docs/manual/README.md#10-改定案で書き直し確認を受けて現行版に反映する)

ほかの章は、マニュアルの[目次](docs/manual/README.md#目次)より。

## 文書の書き方

文書は Markdown で書きます。番号は書かず、行の先頭の記号で章・条・項・号を表します。

```md
# 就業規則                 ← 文書の題名
<!-- clausedown
article: { title: inline }
-->
## 総則                    ← 章（第一章　総則）
### 目的 {#purpose}        ← 条（第1条）。{#名前} を付けると条参照できる
- この規則は、…            ← 第1項（番号なし）
- 前項の規定にかかわらず、… ← 第2項
  - 正社員                 ← 号（一、二…）
    - 有期                 ← 号の細分（イ、ロ…）
- [[purpose]]の規定により… ← 「第1条」に置き換わる。[[purpose:2]] で「第1条第2項」
```
![レンダリングイメージ](docs/manual/images/render_example.png)

| 書き方 | 意味 |
|---|---|
| `### 見出し {branch}` | 枝番号の条（第15条の2） |
| `### {deleted}` | 削除された条（第5条　削除） |
| `### 見出し {n=10}`・`{n=10 b=2}` | 条の番号を指定（第10条・第10条の2）。続条はそこから数える |
| 号の行頭の `{n=3}`・`{b=2}` | 号の番号を指定（三・直前の号の枝番号〔一の二など〕） |
| `## 附則 {supplement}` | 附則（条番号を 1 から振り直す） |
| `[[別名#名前]]` | 設定の `over_links` に登録した他の文書の条（「〇〇条例第2条」）。`[[別名]]` は参照先の題名 |
| `## {closing}` | 後文・署名欄（番号を付けない） |
| `## 別表第一 {appendix}` | 別表。表・図・文章をそのまま載せ採番しない |
| 項・号の下に字下げして書いた表 | その項・号に付く表 |
| 表のセルの `>`・`^` | 右隣・上のセルと結合する（Markdown Preview Enhanced の拡張テーブル記法） |
| ` ```mermaid ` の囲み | 図（流れ図など）。[Pele](https://pele.run/) で SVG にする。Word には画像で挿入 |
| `$…$`・`$$…$$`・` ```math ` の囲み | 数式（LaTeX）。[Temml](https://temml.org/) で MathML にする。Word には独立した数式を画像で挿入 |
| `![説明](images/文書名/日時.png)` | 画像。エディタに貼り付け・ドロップすると、文書と同じディレクトリの `images/文書名/` に保存してこの行を書く。版・PDF・Word にも入る |
| 最初の `##` より前の本文 | 前文 |
| `{break}` だけの行 | 次の要素の前で改ページ |
| `::: {size=9pt cols=25,75}` から `:::` までの行 | 囲んだ条・項・号・表・後文に、文字の大きさ・フォント（`font`）・寄せ（`right` など）・行の高さ（`line`）・表の列の幅を指定する（Pandoc記法）。`{right}` だけの行は次の要素だけに適用 |
| 文の中の `[文字]{size=12pt}` | 囲んだ文字だけに指定する |

番号の付け方は題名の直後の `<!-- clausedown ... -->` に YAML で書きます。画面の「書式設定」からも変更可能

| キー | 選択肢（先頭が既定） |
|---|---|
| `chapter.numeral` | kanji / arabic / fullwidth / none |
| `article.numeral` | arabic / kanji / fullwidth |
| `article.title` | above（前の行）/ inline（条番号の右）/ none |
| `article.numbering` | continuous / perChapter |
| `paragraph.firstNumbered` | false / true |
| `paragraph.numeral` | fullwidth / arabic / circled |
| `paragraph.indent` | nested（項・号を条より下げる）/ flush（項を条と同じ位置に置く・法令式） |
| `item.style` | kanji / paren / circled |
| `subitem.style` | iroha / paren / roman |

---

## For Developer

### 構成

| 部分 | 技術 | 場所 |
|---|---|---|
| 画面 | Nuxt 4（SSR なし）＋ Nuxt UI ＋ Pinia ＋ CodeMirror 6 | `src/renderer/` |
| main プロセス | Electron ＋ isomorphic-git（PC に Git は不要） | `src/main/` |
| 共通 | 条文の解析・番号・書式設定・条単位の差分・3 方向の統合・HTML／Word の出力・Word の取り込み・houritsu の変換 | `src/shared/` |
| サンプルの文書 | サンプルリポジトリの元の文書。アプリに組み込み、版の履歴は `src/main/samples.ts` で生成 | `example_repository/` |
| テスト | vitest・Playwright（画面） | `test/`・`test/e2e/` |

- UIは Nuxt UI と scoped CSS

### 開発

```sh
npm install
npm run dev        # Nuxt の開発サーバー＋Electron
npm test           # 単体テスト（同期・GitHub／GitLab 連携のテストは git http-backend を使うので Git が必要）
npm run test:e2e   # 画面のテスト（ビルドしてから Electron で起動し、主な画面を開いて操作する）
npm run typecheck  # main 側（tsconfig.node.json）と Nuxt 側の両方
npm run build      # out/ に main・preload・画面を出力
npm run dist       # Windows 用のインストーラと macOS 用の dmg・zip をまとめて作る（release/。macOS で実行する）
npm run dist:win   # Windows 用（x64）だけを作る。Windows でも実行できる
npm run dist:mac   # macOS 用（Apple シリコン）だけを作る。macOS で実行する。Intel 用は GitHub Actions で作る
npm run dist:store # Microsoft Store 用の appx を作る（release/。Windows で実行する）
npm run release    # dist と同じものを作り、GitHub Releases に公開する（release:win・release:mac もある。GH_TOKEN が必要）
```

VS Code のターミナルでは `ELECTRON_RUN_AS_NODE=1` が設定されていることがあります。`npm run dev` は自動で外しますが、`electron .` などを直接実行するときは外してください。

macOS 版は Apple の Developer ID で署名・公証していません（アドホック署名）。そのため、ダウンロードした dmg から入れたアプリは、初回の起動を macOS が止めます。「システム設定」→「プライバシーとセキュリティ」の「このまま開く」で起動できます。また、アプリの中からの自動更新はできないので、macOS では更新の確認だけを行い、配布ページを開きます（`src/main/updater.ts`）。ただし Homebrew で入れたときは、アプリを開いたまま `brew update` と `brew fetch` で tap の取り直しとダウンロードを進み具合付きで済ませ、アプリを閉じてから `brew upgrade --cask shiozaki-shota/tap/clausedown` で入れ替えて起動し直します（`src/main/brew.ts`）。インストールのスクリプト（`site/install.sh`）と Homebrew の cask（`packaging/homebrew/clausedown.rb`）は検疫属性を外すので、「このまま開く」は要りません。

GitHub Actions でもビルドできます（`.github/workflows/release.yml`）。

1. `package.json` の `version` を上げてコミットし、同じ版のタグ（`v0.13.0` など）を push します。
2. mac（macOS）と Windows の実行環境で、それぞれネイティブモジュールからビルドします。mac は Apple シリコン用と Intel 用（x64）を 1 回で作ります。dmg・zip・exe・`.blockmap`・`latest.yml`・`latest-mac.yml` は、そのタグの下書きのリリースに上がります。
3. Microsoft Store 用の appx は、実行結果の成果物（`msstore`）に残します。Partner Center の申請にアップロードしてください。
4. 下書きにリリースノートを書いて公開します。

「Run workflow」から手動で実行したときは、リリースには上げず、成果物だけを残します（試しのビルド用）。

リリースを公開すると、`.github/workflows/distribute.yml` が winget-pkgs への PR と、Homebrew の tap（[SHIOZAKI-Shota/homebrew-tap](https://github.com/SHIOZAKI-Shota/homebrew-tap)）の更新を行います。トークン（public_repo）をシークレット `DISTRIBUTE_TOKEN` に登録しておきます。

### GitHub・GitLab との接続の準備

リモートには GitHub、gitlab.com、社内に置いた GitLab が使えます。設定 →「GitHub/GitLab」で、サーバーごとにログインします。認証情報はサーバーごとに分けて暗号化して保存し、トークンはそのサーバーにしか送りません。

利用者がログインしてリポジトリに App をインストールする手順は、操作マニュアルの「[GitHub に接続する](docs/manual/README.md#github-に接続する)」「[GitLab.com に接続する](docs/manual/README.md#gitlabcom-に接続する)」を参照。

**GitHub**：ClauseDown には GitHub App（[ClauseDown](https://github.com/apps/clausedown)）が組み込まれています。

1. 「GitHub/GitLab」→ GitHub の「インストールする」で、自分のアカウント（または組織の Organization）に App をインストールし、使うリポジトリだけを選ぶ（組織で一度だけ）
2. 各 PC で「ログイン」を押し、ブラウザに表示されたコードを入力する

App が読み書きできるのは、インストールのときに選んだリポジトリだけです。権限は Contents・Pull requests・Issues の読み書き（と Metadata の読み取り）です。Issues の権限は、アプリの「課題」を GitHub の課題として使うためのものです。ログインのトークンは 8 時間で切れ、アプリが自動で更新します。client secret は使いません（device flow）。リポジトリのフォークにはこの権限では足りないことがあります。そのときは GitHub のエラーをそのまま画面に出します。

自分の GitHub App を使う場合は、次の手順で作成

1. GitHub の Settings → Developer settings → GitHub Apps → New GitHub App
2. 「Enable Device Flow」にチェック。Webhook は不要。トークンの期限切れ（User-to-server token expiration）は有効のまま
3. Repository permissions：Contents = Read and write、Pull requests = Read and write、Issues = Read and write、Metadata = Read-only
4. Client ID を「詳しい設定」に入力する（または `CLAUSEDOWN_GITHUB_CLIENT_ID` 環境変数）

**GitLab（gitlab.com・社内の GitLab）**：確認依頼はマージリクエスト、承認は GitLab の承認、修正依頼とコメントは GitLab のコメント、納品は GitLab のリリース（納品物を添付）になります。サブグループ（`group/sub/project`）や、`https://example.co.jp/gitlab` のようなパス付きの設置にも対応しています。プロジェクトでは「Developer」以上の役割が必要です。

- **gitlab.com**：ClauseDown の OAuth アプリが組み込まれているので、「ログイン」を押してブラウザに表示されたコードを入力します。GitHub App と違い、GitLab にはリポジトリを選んで許可する仕組みがないため、ログインした人が使えるすべてのプロジェクトが対象になります。

- **社内の GitLab**：セルフホスト版を使用する場合。「社内の GitLab」に URLを入力。ブラウザでログインするには（GitLab の device authorization grant）、その GitLab の管理者が OAuth アプリを登録します。
  1. 管理者エリア → アプリケーションで新規作成
  2. 名前：ClauseDown。リダイレクト URI：使わないので任意の https の URL
  3. **「Confidential」はオフ**（client secret を使わないため）、**「Device authorization grant」はオン**
  4. スコープ：`api`、`read_repository`、`write_repository`
  5. できた Application ID を、サーバーの追加時（または「詳しい設定」）に入力する

- **アクセストークンで使う**：GitLab の「アクセストークン」で同じスコープのトークンを作り、「詳しい設定」に入力します。device flow に対応していない古い GitLab でも使えます。

### 設定と保存先

| 区分 | 開き方 | 保存先 |
|---|---|---|
| アプリ全体 | 左のペインのいちばん下の「設定」 | ローカル（userData の `settings.json`。書き換える前の内容を `settings.json.bak` に残す） |
| リポジトリ | タイトルバーのリポジトリ名 ▾ →「このリポジトリの設定」 | 書式・メモ：作業フォルダの `.clausedown/`（文書と一緒に版管理）<br>承認の決まり・期日の種類：記録用ブランチの `settings/` |

印刷・PDF・Word の書式（本文のフォント・文字の大きさ・行間・余白・ページ番号・新しい文書の書式）は、次の順に優先され、下ほど優先します。項目ごとに上書きするので、書いていない項目は継承します。

1. アプリ全体の設定
2. リポジトリ全体：`.clausedown/style.json`
3. ディレクトリごと：`.clausedown/styles/<ディレクトリ>.json`（下のディレクトリは `.clausedown/styles/株式会社A/人事.json` のように置く）

```json
{ "style": { "font": "BIZ UD明朝 Medium", "fontSize": 11 } }
```

画面で書式を変えると、「書式を変更」という版を自動で保存します。改定案を開いているときはその案の中だけが変わり、現行版に反映すると全体に適用されます。承認の決まりは改定案の中から書き換えられないように、ファイルではなく記録用ブランチに置いています。

### Git の扱い

画面では Git の用語を使わず、次のように言い換えています。

| 画面の言葉 | Git |
|---|---|
| 現行版 | `main`（なければ `master`） |
| 改定案 | `案/<名前>` ブランチ |
| 版を保存 | commit（版に含めるのは、すでに版にあるファイルと `.md` だけ） |
| 同期 | 全ブランチの fetch（prune 付き）＋早送り / push |
| 現行版に反映 | 改定案を main に merge（常にマージコミット）。リモートで確認依頼が出ていれば、GitHub のプルリク・GitLab のマージリクエストをマージ |
| 確認依頼・承認・修正依頼 | アプリの記録（下記）。GitHub ならプルリクとレビュー、GitLab ならマージリクエストと承認・コメントも作る |
| 施行版 | 注釈付きタグ `施行/<ディレクトリ>/<文書名>/<日付>`。付け直したタグは force で送信する |
| 納品 | 記録（下記）。GitHub・GitLab なら `納品/…` タグとリリース（納品物を添付） |
| 期日 | 記録（下記）の `events/<id>.json`。種類は `settings/event-kinds.json` |
| 複製 | 作業フォルダを `.git` ごとコピーし、リモートを外す |
| フォーク | GitHub・GitLab の API でフォークを作り、`origin` をフォークに、元を `upstream` にする |

- **記録用ブランチ** `clausedown-records`：確認依頼・納品・期日・リポジトリの決まり（承認必須か・承認者・期日の種類）を、1 件 1 ファイルの JSON で、種類ごとのディレクトリ（`reviews/`・`deliveries/`・`events/`・`settings/`）に置きます。画面には出しません。追記中心なので、2 台の PC で同時に記録しても統合で消えません。書き換えるファイル（決まり・期日）は、分かれる前から変えた側を残します。期日を消すときは、ファイルを消さず「消した」印を書きます。もう一方の PC の記録から戻ってこないようにするためです。
- **承認の決まり**：「承認必須」にすると、承認されていない改定案は現行版に反映できません。承認後に改定案を変えると承認し直しです。 **アプリだけでは運用上の制限なので、GitHub のブランチ保護や GitLab の保護ブランチ・承認ルールも併せて** 使ってください。
- **統合**：行単位の 3 方向の統合です（jsdiff の差分をもとにした実装。手元の計測では、2 万行の文書でも 30 ミリ秒ほどで終わる）。別の箇所の変更は自動で両方残し、同じ箇所を両方が変えたところだけを画面で 1 か所ずつ解決します。解決の内容をすべて確かめてから作業フォルダに書くので、途中で止まっても半端な状態は残りません。
- **同時の操作**：同期・版の保存・統合・AI の書き込み・記録の書き込みなど、リポジトリを書き換える処理は、リポジトリごとに 1 つずつ順に実行します。
- **書き込み**：文書と設定は、一時ファイルに書いてから名前を変える方法で書きます。
- **改行コード**：CRLF / LF の違いだけでは変更とみなしません（Windows の core.autocrlf への対策）。
- **認証情報**：Electron の `safeStorage`（Windows では DPAPI、macOS ではキーチェーン）で暗号化して保存します。
- **MCP**：Claude Code など向けの `127.0.0.1` のポート（トークンで認証）と、Claude Desktop 向けのソケット（macOS は Unix ドメインソケット、Windows は名前付きパイプ）。Claude Desktop には同梱のスクリプト（`build/mcp-bridge/`）が stdio とソケットを取り次ぎます。
- エンジニアは同じリポジトリを VS Code や git コマンドでそのまま扱えます。

### 期日・有効期間

- 期日・施行日（施行タグ）・納品の記録を、同じタイムラインに出します。
- 有効期間は、文書ごとに施行タグを日付順に並べ、次の施行日の前日までとします。`施行/all/…` のタグは「リポジトリ全体」の行だけに使い、各文書の期間には含めません。
- 繰り返し（毎年・毎月）は月末や 2/29 を月末に丸めます。繰り返す期日の古い回は毎月なら 90 日、毎年なら 400 日より前のものを期限切れに数えません。
- 通知はアプリの起動中に 1 時間ごとに確かめ、1 件につき一度だけ出します。
- iCalendar（.ics）には 1 年前から 5 年先までの、済みでない期日と施行日を入れます。繰り返しは RRULE にせず回ごとの予定にします（月末に丸める決まりを RRULE では書けないため）。回ごとに変わらない識別子（UID）を付けます。取り込み直したときに前の予定を置き換えるか重ねるかは、カレンダーのアプリによって違います。

### 条の沿革・参照元

- 沿革は、施行版（施行タグ）を施行日の順に並べ、新旧対照表と同じ方法で隣り合う版の条を対応づけて、条ごとに制定・新設・改正を記録します。条は `{#名前}`、なければ見出し、なければ番号で同じ条とみなします。変わったかどうかは自分の条番号を除いた本文で比べるので、前に条が足されて番号がずれただけの条は改正に数えません。
- 最後の施行版と今の文書（保存していない変更を含む）を比べ、変わった条に「未施行の変更あり」を付けます。施行日のない版も含めた履歴は、一覧を開いたときに読み込みます。
- 参照元は、同じ文書の中の `[[…]]` から集めます。番号を直接書いた「第5条」は対象にしません。

### 他の文書の条参照

- 参照先は設定のコメントの `over_links` に `別名: パス` か `{ path, repo, ref }` で登録します。パスは参照する文書のある場所からの相対パス、`repo` は https の GitHub・GitLab の URL、`ref` はタグ・ブランチ・コミット（短縮ハッシュ可）です。1 文書に 50 件まで。
- `ref` を省くと、同じリポジトリの文書は参照する側と同じ時点（過去の版を表示しているときはその版）、別のリポジトリの文書は既定ブランチの最新を読みます。
- 別のリポジトリは、アプリに登録済みなら手元のクローンから、未登録ならリモートから読みます。リモートはリポジトリごとに初回だけ取得してよいか確認し、取得した内容を保存して、つながらないときは保存した内容を使います。GitHub では既定ブランチの履歴にないコミットは読みません。
- 参照先の `over_links` はたどりません。納品の記録には、読んだ参照先のコミットを残します。

### AI

AI にできるのは「文書を読む」「機械的なチェック」「作業フォルダの文書を書き換える」までです。版の保存・現行版への反映・施行日・納品・確認依頼は人力でお願いします。

| 使い方 | 準備 | プロトコル |
|---|---|---|
| エディタの「AI」パネル | 設定 →「AI」で使う AI を選ぶ（下の表） | アプリが選んだ AI を直接呼ぶ。よく使う指示（リーガルチェック・文言を整える・条参照を直す・改定内容の説明）はボタン選択 |
| 外部の AI（Claude Code など） | 設定 →「AI」で「外部の AI からつなぐ（MCP）」をオンにし、表示されたコマンドを実行する | アプリの起動中だけ `http://127.0.0.1:<ポート>/mcp` で MCP サーバーを開く。接続用トークンが必要で、ブラウザからの呼び出しと 127.0.0.1 / localhost 以外の Host は遮断します |

| AI | つなぎ方 | 文書の送り先 |
|---|---|---|
| Claude（Anthropic） | API キー（既定のモデル `claude-opus-5-5`） | Anthropic |
| OpenAI・Gemini など（OpenAI 互換） | 接続先（OpenAI／Google Gemini／DeepSeek／LM Studio／その他の URL）と API キー | その接続先 |
| Ollama（ローカル の中） | 不要（`http://127.0.0.1:11434`）。道具（tools）に対応したモデル（qwen3・llama3.1・gpt-oss など）を `ollama pull` しておく | ローカル |
| OpenRouter | ブラウザでログイン（OAuth PKCE。キーは自動で受け取る） | OpenRouter と、選んだモデルの会社 |
| GitHub Models | 「GitHub/GitLab」の GitHub のログインを使う（無料枠・回数制限あり） | GitHub（Microsoft） |

- Claude では thinking・プロンプトキャッシュなど Claude 専用の機能を使います。ほかの AI は OpenAI 互換の Chat Completions（tools）で呼びます。道具をうまく使えないモデルもあるので、まず「接続を試す」と、短い依頼で試してください。
- 道具（`src/main/ai-tools.ts`）は、アプリ内の AI と MCP で共通で、次のものがあります。
  - `list_repos`
  - `list_docs`
  - `read_doc`（行番号と計算した番号〔第3条第2項〕付き）
  - `check_doc`
  - `edit_doc`
  - `write_doc`
  - `list_versions`
  - `read_doc_version`
  - `compare_versions`
- 書き換えられるのは、登録済みのリポジトリの中の `.md` だけです（隠しフォルダ・`.clausedown/`・`.git` には書き込めません）。
- AI が書き換えたとき、エディタにまだ保存していない入力があれば、3 方向で統合します。同じ箇所が重なったときは、エディタの内容を残します。
- AI への指示（役割・Markdown の書き方・リーガルチェックの書式）は `src/shared/ai-presets.ts` にあり、MCP のプロンプトとしても出しています。

### houritsu の形式の変換

- **取り込み**：
  - 先頭の YAML は残し、法令式の書式設定を足します。
  - 章の見出しは元の文のまま残し（`chapter.numeral: none`）、編・節・款・目の見出しは消します。
  - 条・号の番号が自動の番号と違う箇所だけに `{n=… b=…}` を付けます。変換したあとで条文を解析し直し、条の番号を元の番号と比べ、合わないものを知らせます。
  - HTML の表は Markdown の表にします。結合したセルは `>`・`^` で残します。
  - 変換した文書はまとめて 1 つの版にします。途中で失敗したときは、書き換えた文書を前の版の内容に戻します。
- **書き出し**：条・項・号の番号を本文に書き込み、続いて削除された条を「第X条から第Y条まで」「第X条及び第Y条」にまとめます。

### Word 文書の取り込み

- .docx の `word/document.xml`・`styles.xml`・`numbering.xml`・`docProps/core.xml` だけを展開し、小さな XML の読み取り（`src/shared/word-import/xml.ts`）で段落と表にします。
- 自動の段落番号は `numbering.xml` の書式（`第%1条`・漢数字・全角数字・イロハなど）から文字にして、文字で書いた番号と同じように扱います。変更履歴の削除は捨て、挿入は残します。
- 行の先頭の番号の種類（`２`・`2.`・`②`・`一`・`（1）`・`イ` など）を、出てきた順に項・号・細分に割り当てます。項の番号が順に続かない丸数字や算用数字は号とみなします。
- 読み取った番号の書き方から書式設定（法令式か契約書式か、漢数字か算用数字か、見出しの位置）を決め、番号が自動の番号と違う条だけに `{n=… b=…}` を付けます。
- 新しいリポジトリに文書を 1 つ書いて最初の版にします。途中で失敗したときは、作ったフォルダを消します。

## ライセンス

[MIT License](LICENSE)

---

`example_repository/houritsu/` の法令は houritsu（Kohei-Wada、CC BY 4.0）の Markdown を使っています。
また、houritsu形式のMDを自動変換でインポートエクスポートが可能です。
