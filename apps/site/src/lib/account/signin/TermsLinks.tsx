import { privacyUrl, termsUrl } from "@sprocket/course";
import { Link } from "@tanstack/react-router";
import { useSite } from "#lib/site.ts";

/** "Terms of Use and Privacy Policy", as links. */
export function TermsLinks({ guidelines = false }: { guidelines?: boolean }) {
  const { origin } = useSite();
  return (
    <>
      <a href={termsUrl(origin)} className="link">
        Terms of Use
      </a>
      {guidelines ? ", " : " and "}
      <a href={privacyUrl(origin)} className="link">
        Privacy Policy
      </a>
      {guidelines && (
        <>
          , and{" "}
          <Link to="/guidelines" className="link">
            Community Guidelines
          </Link>
        </>
      )}
    </>
  );
}
