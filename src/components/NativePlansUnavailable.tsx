import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export function NativePlansUnavailable() {
  return (
    <main className="min-h-screen bg-background text-foreground p-6 flex flex-col items-center justify-center gap-6">
      <p>Plans are not available for purchase in this mobile release.</p>
      <Button asChild><Link to="/">Back to Eblocki</Link></Button>
    </main>
  );
}
