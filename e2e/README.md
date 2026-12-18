# Practice run

`run.py` loads the practice build of the extension (`pnpm build:practice`) into a throwaway Chrome profile and drives it through the twelve mock data-broker sites, playing the person: it fills in the synthetic profile, answers "is this you?", approves every preview it is shown (the worst case), does the CAPTCHA and the email confirmation, then lets 30, 45, 60 and 90 days pass.

It scores the run from the sandbox's own record of what it received, so a bug in the extension cannot mark its own homework.

- `sandbox.py` and `persona.json` are copied unchanged from [kglatt/ai-systems-projects](https://github.com/kglatt/ai-systems-projects), `projects/03-personal-data-removal-agent/poc/`. The brokers are fictional and the persona ("Jane Example") is synthetic.
- Chrome is told to resolve `*.test` to the sandbox and every `*.example` name to a tripwire that records any request at all (the off-site redirect and the scam link point there).
- Nothing leaves the machine. The practice build is written to `dist-e2e`, never `dist`, and `pnpm check` fails if anything from it ends up in the shipped build.

```bash
pnpm build:practice
python3 e2e/run.py                       # headless
HEADFUL=1 xvfb-run -a python3 e2e/run.py # with a real window, under a virtual display
python3 e2e/run.py --keep-shots shots    # save screenshots of the tool page
```

Needs `pip install playwright` and a Chrome (`CHROME=/path/to/chrome`). It is not part of CI.
