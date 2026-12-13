# renovate-config

Renovate の設定済みプリセット。

`renovate.json` の `extends` に設定して使う。

```json
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": ["github>hiroxto/renovate-config"]
}
```

プリセットについて詳しくは [Renovateのドキュメント](https://docs.renovatebot.com/config-presets/) を参照。

[Shareable Config Presets | Renovate Docs](https://docs.renovatebot.com/config-presets/)

## デフォルト設定

`github>hiroxto/renovate-config` を指定すると `default.json` が読み込まれる。

- 通常の更新は日本時間の毎週月曜日 9:00〜21:00 に新しいブランチを作成する。
- リリースを安定と判定するまでの最低経過時間（`minimumReleaseAge`）は1日とする。
  - パッケージマネージャーの設定にある最低経過時間と連携させる（`minimumReleaseAgePackageManagerSync`）。パッケージマネージャー自身が最低経過時間を守る場合、ロックファイルのメンテナンスはリリース日時を待たず、`renovate/stability-days` もすぐに成功になる。
- リポジトリごとに同時に開ける Renovate の PR 数に上限を設けない（`prConcurrentLimit` は `0`）。
- レビュアーは `hiroxto` を指定する。
- ロックファイルのメンテナンスは日本時間の毎週月曜日 9:00〜21:00 に行う。
- 依存関係のバージョンを固定する更新には [`schedule:daily`](https://docs.renovatebot.com/presets-schedule/#scheduledaily) を適用する。
- GitHub Actions のダイジェストの固定と更新は時間帯を制限しない。
- 脆弱性を修正する更新は、スケジュールや `minimumReleaseAge` に関係なく、すぐに PR を作成する。
- HashiCorp の CI 侵害（[HCSEC-2026-64](https://discuss.hashicorp.com/t/hcsec-2026-64-security-update-regarding-hashicorp-ci-systems/78844)）を受けて、次の更新を一時的に停止している。
  - Terraform の provider と module
  - Terraform 本体（`hashicorp/terraform`）
  - GitHub Actions の `hashicorp/setup-terraform`
  - `.terraform.lock.hcl` のロックファイルのメンテナンス

読み込まれる Renovate 標準のプリセットは [`default.json`](default.json) を参照。

## デフォルトでは読み込まれないプリセット

利用するには、リポジトリの `renovate.json` の `extends` で明示的に指定する。
デフォルト設定と併用する場合は、以下の順序で指定する。

```json
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": [
    "github>hiroxto/renovate-config",
    "github>hiroxto/renovate-config:scheduleMonthlySecondMonday"
  ]
}
```

### scheduleMonthlySecondMonday.json

通常の更新ブランチを日本時間の毎月第2月曜日 9:00〜21:00 に作成する。
ロックファイルのメンテナンス、依存関係のバージョン固定、GitHub Actions のダイジェストの固定と更新には、既存の個別スケジュールを適用する。

## 設定を上書きする

単に設定を上書きするだけなら， `renovate.json` 内で上書きする。

```json
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": ["github>hiroxto/renovate-config"],
  "schedule": ["every weekend"]
}
```

標準プリセットの一部を除外するには `ignorePresets` に指定する。

```json
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": ["github>hiroxto/renovate-config"],
  "ignorePresets": ["group:phpstan"]
}
```
