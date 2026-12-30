# Publishing BloodForm

Pushing to `main` starts [Deploy BloodForm](https://github.com/Felsilva15/blood-form/actions/workflows/deploy.yml).
GitHub Actions compiles the Blood kernel and UI, checks both policies and runs the model and Chrome tests.
A failed build leaves the previous site in place. When builds overlap, only the current head of `main` can publish.

The publish job copies the tested workbench, gallery, offline ZIP, licenses and source commit ID to the
`hostinger` branch. Hostinger watches this branch through its GitHub connection for
`bloodform.silvafelipe.dev` and publishes its root to that site's `public_html`.
Keep this branch separate from `main`. It contains generated files only.
No hosting credentials or local agent configuration are needed in GitHub.

The workflow compares the public files against the release. After the first automatic release,
[version.txt](https://bloodform.silvafelipe.dev/version.txt) identifies the deployed source commit.
If verification fails after a push to `hostinger`, check the site's **Advanced → GIT** deployment logs.
Run the workflow on `main` to retry the current release. To roll back, revert the affected change on
`main` and push the revert.

To temporarily run builds without publishing, set the GitHub Actions repository variable
`BLOODFORM_DEPLOYMENTS_PAUSED` to `true`. Delete the variable to resume deployment on the next push.
