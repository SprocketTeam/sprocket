# Sprocket

Sprocket is a studio for making apps, games, and websites in the browser, with blocks or code. Both are views of the same program, so you can start with blocks, look at the TypeScript that they make, and edit either one.

- Studio: [studio.sprocket.ethen.net](https://studio.sprocket.ethen.net)
- Courses: [sprocket.ethen.net/academy](https://sprocket.ethen.net/academy)
- Documentation: [docs.sprocket.ethen.net](https://docs.sprocket.ethen.net)

## Run it on your computer

You need [Vite+](https://viteplus.dev), which installs the right versions of Node.js and pnpm.

```sh
vp install
vp run dev
```

This starts the site on port 3000, the studio on 3001, the docs on 3002, and the rooms server for multiplayer on 3003. Nothing needs a password or a key: accounts, sharing, and multiplayer work with local databases, and emails are written to `logs/dev.log`. To turn on something that does need a key, such as GitHub sign-in, put it in a file named `.env` in that app's folder. The `env.ts` beside it lists every value and says what it does.

Academy has no lessons in a copy of this repository, because the lessons and their answers are in a private one. Everything else works without them.

Before you change something, read [AGENTS.md](./AGENTS.md), which says where things are and how we write code. How it's built, and why, is in [Working on Sprocket](https://docs.sprocket.ethen.net/development).

```sh
vp check        # format, lint, and types
vp run -r test  # every test
```

## Contribute

See [CONTRIBUTING.md](./CONTRIBUTING.md). To report a security problem, see [SECURITY.md](./SECURITY.md).

## License

- The code is under the [MIT License](./LICENSE).
- The templates that Sprocket comes with are [CC0](https://creativecommons.org/publicdomain/zero/1.0/), so you can use them in anything without credit. Their art and sounds are CC0 too, and a `SOURCES.md` beside them says who made each one.
- The fonts in `apps/studio/public/templates/fonts` are under the [SIL Open Font License](./apps/studio/public/templates/fonts/OFL.txt).
- The Sprocket name and logo are not included, and all rights to them are reserved. A copy that you host for other people needs its own: see [Working on Sprocket](https://docs.sprocket.ethen.net/development).
