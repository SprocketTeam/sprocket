import { cn } from "@sprocket/ui/lib/utils";
import type { ComponentProps } from "react";
import * as AccordionPrimitive from "@ui-sdk/react/accordion";

function Accordion({ ...props }: ComponentProps<typeof AccordionPrimitive.Accordion>) {
  return <AccordionPrimitive.Accordion {...props} />;
}

function AccordionItem({ ...props }: ComponentProps<typeof AccordionPrimitive.AccordionItem>) {
  return <AccordionPrimitive.AccordionItem {...props} />;
}

/** The button that opens the item, in a heading, so a screen reader can go from one to the next. */
function AccordionTrigger({
  heading = <h3 />,
  headingClassName,
  ...props
}: ComponentProps<typeof AccordionPrimitive.AccordionTrigger> & {
  heading?: ComponentProps<typeof AccordionPrimitive.AccordionHeader>["render"];
  headingClassName?: string;
}) {
  return (
    <AccordionPrimitive.AccordionHeader render={heading} className={cn("flex", headingClassName)}>
      <AccordionPrimitive.AccordionTrigger {...props} />
    </AccordionPrimitive.AccordionHeader>
  );
}

function AccordionContent({
  className,
  ...props
}: ComponentProps<typeof AccordionPrimitive.AccordionPanel>) {
  return (
    <AccordionPrimitive.AccordionPanel
      className={cn(
        "motion-collapse [--collapsible-panel-height:var(--accordion-panel-height)]",
        className,
      )}
      {...props}
    />
  );
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };
