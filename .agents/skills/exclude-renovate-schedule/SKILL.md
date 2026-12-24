---

name: exclude-renovate-schedule
description: 特定の日や期間だけRenovateの更新を停止・除外したいと依頼されたとき（年末年始、連休、リリース凍結期間など）や、その除外を取り消すPRを作成するときに使う。曜日や時間帯を継続的に変える依頼には使わない。
---

# 特定の日や期間をRenovateのスケジュールから除外する

`default.json` の `schedule` に除外条件を追加するPRと、その条件を削除するPRを作成する。

## 対象期間を確認する

- 対象日、または対象期間の開始日と終了日をユーザーから受け取る。年が省略されていて1つに決まらないときや、日付がないときは確認する。
- 日付は日本時間で扱い、開始日の0:00から終了日の24:00までを除外する。
- 開始日が今日以前なら、PRをマージするまでは更新が止まらないことを伝える。

## 変更する範囲

| 対象                         | 扱い                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------- |
| `default.json` の `schedule` | 対象期間を除外する式にする                                                                |
| `vulnerabilityAlerts`        | 変更しない。期間中も元のスケジュールで実行する                                            |
| `description`                | 変更も追加もしない。一時的な変更のため                                                    |
| `README.md`                  | 変更しない。PRテンプレートではREADME.mdの更新を規定しているが、特定日の除外には適用しない |

更新の停止に `enabled: false` は使わない。既存の更新PRが自動で閉じられるためである。

## schedule式を書く

変更前の式の後ろに `except` と除外条件を付ける。

```text
<変更前の式> except on the <日> day of <月> in <年>
<変更前の式> except on the <開始日> through <終了日> day of <月> in <年>
<変更前の式> except <1つ目の条件> also <2つ目の条件>
```

- 日は `1st`、`2nd`、`3rd`、`4th` のような序数、月は `December` のような英語名で書く。
- 年を必ず書く。省くと、翌年以降の同じ日も止まる。
- 月をまたぐ期間は月ごとに条件を分け、`also` でつなぐ。1つの条件に2つの月を書くと、意図と異なる日が除外される。
- 変更前の式にすでに `except` があるときは、その条件を残し、末尾に `also <今回の条件>` を追加する。

2026年12月26日から2027年1月3日までを除外する条件は次のとおり。

```text
except on the 26th through 31st day of December in 2026 also on the 1st through 3rd day of January in 2027
```

`vulnerabilityAlerts` を除くすべての `schedule` に、同じ除外条件を付ける。次の2つの書き方には `except` を付けられないため、除外条件を付ける前に置き換える。

| 変更前                                          | 置き換える式                                                           |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| `"extends": ["schedule:daily"]`（`pin`）        | `extends` を削除し、`"schedule": ["before 4am except ..."]` を指定する |
| `"at any time"`（GitHub Actionsのダイジェスト） | `"on Sunday through Saturday except ..."`                              |

`except` を使うテキスト形式の式は、Renovateの公式文書で非推奨とされ、将来のメジャー版で削除される予定である。cron形式には日付を除外する構文がないため、このスキルではテキスト形式を使う。検証で式の解析に失敗したら、[公式文書](https://docs.renovatebot.com/key-concepts/scheduling/)で対応状況を調べ、代わりの方法をユーザーに相談する。

## 検証する

`node_modules` がなければ、先に `npm ci` を実行する。

```bash
mise run format
mise run renovate-config-validator:all
LOG_LEVEL=fatal node .agents/skills/exclude-renovate-schedule/scripts/verify-schedule.mjs <開始日> <終了日> origin/master
```

日付は `2026-12-26` の形式で渡す。1日だけなら、開始日と終了日に同じ日付を渡す。3つ目の引数には、変更前の `default.json` があるGitの参照を指定する。

`renovate-config-validator` が調べるのは式の構文だけで、除外される日付の誤りは検出できない。`verify-schedule.mjs` は変更前後の設定をRenovate本体の判定処理に渡し、前後35日と翌年の同じ範囲について、30分間隔で次の点を確認する。

- 期間中は、脆弱性対応を除くすべての `schedule` が実行対象外になる。
- 期間外は、変更前と判定が一致する。
- 脆弱性対応の `schedule`、`description`、その他の設定が変わっていない。

`NG` が出たら式を直し、再実行する。「0時間分の実行が止まる」と表示された `schedule` は、期間中にもともと実行予定がない。該当するものがあれば、PRの概要に「停止する更新」として書かず、ユーザーに伝える。

## 作業の流れ

### 1. 除外条件を追加するPRを作成する

1. `origin/master` を取得し、そこから作業ブランチを作成する（例: `feature/exclude-2026-12-26-2027-01-03`）。
2. `default.json` を変更し、検証する。
3. コミットし、[PRテンプレート](../../../.github/pull_request_template.md)に沿ってPRを作成する。
   - 概要に、対象期間、停止する更新、脆弱性対応は停止しないことを書く。
   - 停止しないものとして、次の2点を書く。
     - 独自に `schedule` を指定しているリポジトリの通常の更新。`scheduleMonthlySecondMonday.json` を使うリポジトリも含む。
     - 作成済みのブランチとPR。期間中もRenovateによって更新されることがある。
   - チェックリストの理由の欄には「期間を指定した一時的な停止であるためREADME.mdの更新は不要」と書く。
4. PRのURLを伝え、マージされたら除外条件を削除するPRを作成することを知らせる。PRは、ユーザーに指示されない限りマージしない。

### 2. マージ後に、除外条件を削除するPRを作成する

対象期間の終了を待たず、除外条件を追加したPRのマージを確認したら作成する。

1. `gh pr view <番号> --json state,mergeCommit` で `MERGED` になっていることを確認する。
2. `origin/master` を取得し、そこから作業ブランチを作成する（例: `feature/restore-schedule-2026-12-26-2027-01-03`）。
3. `git revert --no-commit -m 1 <mergeCommitのoid>` で変更を取り消し、`revert:` で始まるメッセージでコミットする。コンフリクトしたら、今回の除外条件だけを削除し、マージ後に加わった他の変更は残す。
4. `git diff <mergeCommitのoid>^1 HEAD -- default.json` を実行する。差分がないこと、または除外条件を追加したPRのマージ後に加わった他の変更だけであることを確認する。
5. `mise run format:check` と `mise run renovate-config-validator:all` を実行する。
6. PRを作成する。概要の前に、元のPRの番号とマージできる日を次の形式で書く。マージできる日は終了日の翌日とし、`Merge-After: YYYY-MM-DD` の形式で1行だけ書く。この行をもとに、[merge-after.yml](../../../.github/workflows/merge-after.yml)がコミットステータス `merge-after` を、その日になるまで `pending` にする。チェックリストの理由の欄には、除外条件を追加したPRと同じ文を書く。

```markdown
> [!NOTE]
> 一時的なスケジュール変更のPR #123 を打ち消すPRです。
> Merge-After: 2027-01-04

# 概要

- 変更概要
```

7. PRのURLとマージできる日を伝える。期間が終わる前にマージすると除外が解除されるため、自動マージは設定しない。
