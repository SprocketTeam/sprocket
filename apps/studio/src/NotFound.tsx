import { Link } from "@tanstack/react-router";
import { btnClass } from "./errors/buttons.ts";
import { ErrorPage } from "./errors/ErrorPage.tsx";

export function NotFound() {
  return (
    <ErrorPage
      title="Page not found"
      code={404}
      icon="question"
      actions={
        <Link to="/" className={btnClass("primary", "lg", false)}>
          Go home
        </Link>
      }
    >
      There's no page at this address.
    </ErrorPage>
  );
}
