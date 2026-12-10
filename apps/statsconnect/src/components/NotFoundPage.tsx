import { Button, Page, PageHeader } from "@statsconnect/site-ui";

export function NotFoundPage() {
  return (
    <Page className="hub-stack">
      <PageHeader
        eyebrow="404 · Page not found"
        title="This page does not exist"
        description="The link may be outdated, or the page has moved. Return home to continue."
      />
      <div>
        <Button href="/" variant="primary">Back to lobby</Button>
      </div>
    </Page>
  );
}
