import { Link } from "react-router-dom";
import { buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/brand";

export default function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center px-6">
      <div className="max-w-sm text-center">
        <Logo />
        <h1 className="mt-8 font-heading text-3xl font-semibold">Page not found</h1>
        <p className="mt-2 text-slate-600">The link may be old or mistyped. If you scanned a table QR, please ask the staff for help.</p>
        <Link to="/" className={buttonVariants({ className: "mt-6" })} data-testid="notfound-home-link">Go to home</Link>
      </div>
    </div>
  );
}
