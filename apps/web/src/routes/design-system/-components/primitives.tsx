import { useHotkey } from "@tanstack/react-hotkeys";
import { useSelector } from "@tanstack/react-store";
import {
  ArrowLeftRightIcon,
  ChartColumnIcon,
  ChevronDownIcon,
  CommandIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  InboxIcon,
  KeyRoundIcon,
  LayoutGridIcon,
  PiggyBankIcon,
  PlusIcon,
  RefreshCwIcon,
  SettingsIcon,
  TargetIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";

import { SegmentedControl } from "#/components/segmented-control.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Calendar } from "#/components/ui/calendar.tsx";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "#/components/ui/combobox.tsx";
import {
  CommandMenu,
  CommandMenuDialog,
  CommandMenuEmpty,
  CommandMenuFooter,
  CommandMenuInput,
  CommandMenuList,
  type CommandMenuItemData,
} from "#/components/ui/command-menu.tsx";
import { DatePicker } from "#/components/ui/date-picker.tsx";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#/components/ui/dialog.tsx";
import { DropdownContent, DropdownMenu, DropdownTrigger } from "#/components/ui/dropdown.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { Input } from "#/components/ui/input.tsx";
import { MenuItem } from "#/components/ui/menu-item.tsx";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "#/components/ui/popover.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import { Select, SelectContent, SelectItem, SelectTrigger } from "#/components/ui/select.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "#/components/ui/sheet.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { Tabs, TabsItem } from "#/components/ui/tabs.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { Toggle } from "#/components/ui/toggle.tsx";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { Tooltip, TooltipGroup } from "#/components/ui/tooltip.tsx";
import { KeyCaps } from "#/lib/key-cap.tsx";
import { calendarOptions, dateLocale } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";

import { accounts, categories } from "./fixtures.ts";
import { Example, Section, StateMatrix, previewState } from "./showcase.tsx";

const buttonVariants = ["primary", "secondary", "tertiary", "ghost", "destructive"] as const;

function Actions() {
  const [period, setPeriod] = useState("1y");
  return (
    <Section
      id="actions"
      title="Actions"
      description="Fluid buttons: primary is ink on black, there is no brand accent. Focus is the 1px gold ring."
    >
      <Example title="Button states" caption="Every state pinned with data-preview.">
        <StateMatrix
          rows={buttonVariants}
          states={["default", "hover", "focus", "active", "disabled", "loading"]}
          render={(variant, state) => (
            <Button
              variant={variant}
              loading={state === "loading"}
              {...(state === "loading" ? {} : previewState(state))}
            >
              Save
            </Button>
          )}
        />
      </Example>
      <div className="grid gap-4 md:grid-cols-2">
        <Example title="Sizes, icons and shortcuts" caption="36px default, 28px compact.">
          <Button leadingIcon={PlusIcon} shortcut="N">
            New
          </Button>
          <Button variant="secondary" size="compact" leadingIcon={CopyIcon}>
            Duplicate
          </Button>
          <Button variant="primary" shortcut="⌘↵">
            Save
          </Button>
          <Button variant="ghost" size="icon" aria-label="Sync now">
            <RefreshCwIcon />
          </Button>
          <Button variant="ghost" size="icon-compact" aria-label="Settings">
            <SettingsIcon />
          </Button>
          <Button variant="destructive" leadingIcon={Trash2Icon}>
            Delete
          </Button>
        </Example>
        <Example
          title="Segmented control and toggles"
          caption="One value, always set. ToggleGroup for several on/off options."
        >
          <SegmentedControl aria-label="Period" value={period} onValueChange={setPeriod}>
            {["1m", "3m", "ytd", "1y", "all"].map((value) => (
              <ToggleGroupItem key={value} value={value}>
                {value === "ytd" ? "YTD" : value === "all" ? "All" : value.toUpperCase()}
              </ToggleGroupItem>
            ))}
          </SegmentedControl>
          <ToggleGroup aria-label="Series" multiple defaultValue={["income"]} size="sm">
            <ToggleGroupItem value="income">Income</ToggleGroupItem>
            <ToggleGroupItem value="expenses">Expenses</ToggleGroupItem>
            <ToggleGroupItem value="transfers">Transfers</ToggleGroupItem>
          </ToggleGroup>
          <Toggle aria-label="Hide savings" size="sm">
            <EyeOffIcon />
          </Toggle>
        </Example>
        <Example title="Badges" caption="Money tones tint at 12%.">
          <Badge>2 pending</Badge>
          <Badge variant="outline">Planned</Badge>
          <Badge variant="income">+6,7%</Badge>
          <Badge variant="negative">−12%</Badge>
          <Badge variant="savings">+1 365 040 ₸</Badge>
          <Badge variant="transfer">Transfer</Badge>
          <Badge variant="default">New</Badge>
        </Example>
        <Example title="Key caps" caption="KeyCaps from lib/key-cap: one cap per key.">
          <KeyCaps keys="⌘K" />
          <KeyCaps keys="⇧⌘O" />
          <KeyCaps keys={["Esc"]} />
          <span className="rounded-lg bg-primary px-2 py-1">
            <KeyCaps keys="⌘↵" tone="inverted" />
          </span>
        </Example>
      </div>
    </Section>
  );
}

function Inputs() {
  const locale = useSelector(localeAtom);
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [account, setAccount] = useState<string>(accounts[0].value);
  const [category, setCategory] = useState("household");
  const [hideSavings, setHideSavings] = useState(false);
  const [includeTransfers, setIncludeTransfers] = useState(true);
  const [date, setDate] = useState<Date | undefined>(new Date(2026, 11, 2));

  return (
    <Section
      id="inputs"
      title="Inputs"
      description="Fluid fields: a 1px outline on the surface, the hover wash, and a border that darkens on focus. Labels sit above, muted."
    >
      <Example title="Field states">
        <StateMatrix
          rows={["input"] as const}
          states={["default", "hover", "focus", "disabled", "invalid"]}
          render={(_, state) => (
            <Input
              aria-label={`Payee, ${state}`}
              placeholder="Payee"
              className="w-40"
              aria-invalid={state === "invalid" || undefined}
              {...previewState(state)}
            />
          )}
        />
      </Example>
      <div className="grid gap-4 md:grid-cols-2">
        <Example title="Connect and unlock" caption="InputGroup with a show/hide button.">
          <FieldGroup className="w-full max-w-sm">
            <Field>
              <FieldLabel htmlFor="ds-token">ZenMoney token</FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <KeyRoundIcon />
                </InputGroupAddon>
                <InputGroupInput
                  id="ds-token"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Paste the token"
                />
              </InputGroup>
              <FieldDescription>It stays in this browser.</FieldDescription>
            </Field>
            <Field data-invalid>
              <FieldLabel htmlFor="ds-passphrase">Passphrase</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  id="ds-passphrase"
                  type={showPassphrase ? "text" : "password"}
                  autoComplete="current-password"
                  defaultValue="correct horse"
                  aria-invalid
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    aria-label={showPassphrase ? "Hide passphrase" : "Show passphrase"}
                    aria-pressed={showPassphrase}
                    onClick={() => setShowPassphrase((shown) => !shown)}
                  >
                    {showPassphrase ? <EyeOffIcon /> : <EyeIcon />}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
              <FieldError>That passphrase does not open this data.</FieldError>
            </Field>
            <Field data-disabled>
              <FieldLabel htmlFor="ds-disabled">Server</FieldLabel>
              <Input id="ds-disabled" disabled defaultValue="api.zenmoney.ru" />
            </Field>
          </FieldGroup>
        </Example>
        <Example title="Pickers" caption="Select, Combobox and DatePicker from Fluid.">
          <FieldGroup className="w-full max-w-sm">
            <Field>
              <FieldLabel>Account</FieldLabel>
              <Select value={account} onValueChange={setAccount}>
                <SelectTrigger placeholder="Choose an account" />
                <SelectContent>
                  {accounts.map((item, index) => (
                    <SelectItem key={item.value} index={index} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Category</FieldLabel>
              <Combobox
                items={categories.map(({ value, label }) => ({ value, label }))}
                value={category}
                onValueChange={setCategory}
              >
                <ComboboxInput placeholder="Search categories" />
                <ComboboxContent>
                  <ComboboxEmpty>No category by that name</ComboboxEmpty>
                  <ComboboxList>
                    {(item) => (
                      <ComboboxItem
                        key={typeof item === "string" ? item : item.value}
                        value={typeof item === "string" ? item : item.value}
                      >
                        {typeof item === "string" ? item : item.label}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            </Field>
            <Field>
              <FieldLabel>Date</FieldLabel>
              <DatePicker
                value={date}
                onValueChange={setDate}
                locale={dateLocale(locale)}
                calendarProps={calendarOptions(locale)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="ds-comment">Comment</FieldLabel>
              <Textarea id="ds-comment" placeholder="Add a comment" />
            </Field>
          </FieldGroup>
        </Example>
        <Example title="Settings controls">
          <FieldGroup className="w-full max-w-sm">
            <Switch
              label="Hide savings"
              checked={hideSavings}
              onToggle={() => setHideSavings((hidden) => !hidden)}
            />
            <Field orientation="horizontal">
              <Checkbox
                id="ds-transfers"
                checked={includeTransfers}
                onCheckedChange={setIncludeTransfers}
              />
              <FieldLabel htmlFor="ds-transfers">Show transfers in the list</FieldLabel>
            </Field>
          </FieldGroup>
        </Example>
        <Example title="Calendar">
          {/* The month title's slide layer reaches past the grid; a popup clips it, so inline
              the example does too. */}
          <div className="overflow-hidden p-1">
            <Calendar
              mode="single"
              selected={date}
              onSelect={setDate}
              {...calendarOptions(locale)}
            />
          </div>
        </Example>
      </div>
    </Section>
  );
}

function Navigation() {
  const [tab, setTab] = useState(0);
  return (
    <Section id="navigation" title="Navigation and structure">
      <div className="grid gap-4 md:grid-cols-2">
        <Example title="Tabs" caption="The editor's kinds of operation.">
          <Tabs selectedIndex={tab} onSelect={setTab}>
            {["Expense", "Income", "Transfer", "Debt"].map((label, index) => (
              <TabsItem key={label} index={index} label={label} />
            ))}
          </Tabs>
        </Example>
        <Example title="Collapsible group" caption="An accounts panel group.">
          <Collapsible defaultOpen className="flex w-full flex-col gap-1">
            <CollapsibleTrigger
              className="self-start"
              render={<Button variant="ghost" size="compact" trailingIcon={ChevronDownIcon} />}
            >
              Cards and accounts
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col gap-1 px-3 type-body">
              {accounts.slice(0, 3).map((item) => (
                <span key={item.value}>{item.label}</span>
              ))}
            </CollapsibleContent>
          </Collapsible>
        </Example>
        <Example title="Scroll area and separator">
          <ScrollArea className="h-32 w-full">
            <div className="flex flex-col gap-2 pr-3">
              {Array.from({ length: 12 }, (_, index) => (
                <div key={index} className="flex flex-col gap-2">
                  <span>Operation {index + 1}</span>
                  <Separator />
                </div>
              ))}
            </div>
          </ScrollArea>
        </Example>
        <Example title="Card" stage="page" caption="The surface primitive: fill, 12px, no border.">
          <Card className="w-full">
            <CardHeader>
              <CardTitle>Planned</CardTitle>
              <CardDescription>What is still to pay this month</CardDescription>
              <CardAction>4 of 4 paid</CardAction>
            </CardHeader>
            <CardContent>Internet, gym, rent and deposit interest.</CardContent>
            <CardFooter>
              <Button variant="tertiary" size="compact">
                Show all
              </Button>
            </CardFooter>
          </Card>
        </Example>
      </div>
    </Section>
  );
}

function Feedback() {
  return (
    <Section
      id="feedback"
      title="Feedback"
      description="Every data region has an empty, a loading and an error state."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Example title="Alerts">
          <Alert>
            <InboxIcon />
            <AlertTitle>Synced 2 minutes ago</AlertTitle>
            <AlertDescription>Changes made on your phone appear on the next sync.</AlertDescription>
          </Alert>
          <Alert variant="destructive">
            <TriangleAlertIcon />
            <AlertTitle>Sync failed</AlertTitle>
            <AlertDescription>ZenMoney did not answer. Your data is safe here.</AlertDescription>
            <AlertAction>
              <Button variant="secondary" size="compact">
                Retry
              </Button>
            </AlertAction>
          </Alert>
        </Example>
        <Example title="Toast" caption="Base UI toast, one viewport at the root.">
          <Button
            variant="secondary"
            onClick={() =>
              toast.add({ title: "Saved", description: "Groceries, 9 384,50 ₸", type: "success" })
            }
          >
            Show a toast
          </Button>
          <Button
            variant="tertiary"
            onClick={() =>
              toast.add({
                title: "Could not save",
                description: "You are offline. It will save when you are back.",
                type: "error",
              })
            }
          >
            Show an error toast
          </Button>
        </Example>
        <Example title="Loading" caption="Skeletons the size of the real rows; a spinner for sync.">
          <div className="flex w-full flex-col gap-3">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-center gap-3">
                <Skeleton className="size-7 rounded-full" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-3.5 w-1/2" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
                <Skeleton className="h-3.5 w-16" />
              </div>
            ))}
            <span className="flex items-center gap-2 text-muted-foreground">
              <Spinner aria-label="Syncing" /> Syncing
            </span>
          </div>
        </Example>
        <Example title="Empty">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <InboxIcon />
              </EmptyMedia>
              <EmptyTitle>No operations in December</EmptyTitle>
              <EmptyDescription>Add one, or pick another month.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="compact" leadingIcon={PlusIcon}>
                New operation
              </Button>
            </EmptyContent>
          </Empty>
        </Example>
      </div>
    </Section>
  );
}

const commands: CommandMenuItemData[] = [
  { value: "overview", label: "Overview", group: "Go to", icon: LayoutGridIcon, shortcut: "g o" },
  { value: "transactions", label: "Transactions", group: "Go to", icon: ArrowLeftRightIcon },
  { value: "savings", label: "Savings", group: "Go to", icon: PiggyBankIcon },
  { value: "analytics", label: "Analytics", group: "Go to", icon: ChartColumnIcon },
  { value: "new", label: "New operation", group: "Actions", icon: PlusIcon, shortcut: "n" },
  { value: "sync", label: "Sync now", group: "Actions", icon: RefreshCwIcon },
];

const railItems = [
  { label: "Overview", icon: LayoutGridIcon },
  { label: "Transactions", icon: ArrowLeftRightIcon },
  { label: "Savings", icon: PiggyBankIcon },
  { label: "Analytics", icon: ChartColumnIcon },
  { label: "Budgets", icon: TargetIcon },
] as const;

function Overlays() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  // The palette's own listener is off (`shortcut={null}`): app shortcuts go through TanStack
  // Hotkeys.
  useHotkey("Mod+K", () => setPaletteOpen((open) => !open));

  return (
    <Section id="overlays" title="Overlays" description="A real trigger for each overlay.">
      <div className="grid gap-4 md:grid-cols-2">
        <Example title="Tooltips" caption="A rail of icon buttons shares one gliding bubble.">
          <nav aria-label="Rail sample" className="flex flex-col gap-1">
            <TooltipGroup>
              {railItems.map(({ label, icon: Icon }) => (
                <Tooltip key={label} content={label} side="right">
                  <Button variant="ghost" size="icon" aria-label={label}>
                    <Icon />
                  </Button>
                </Tooltip>
              ))}
            </TooltipGroup>
          </nav>
          <Tooltip content="Command menu" shortcut="⌘K">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Command menu"
              onClick={() => setPaletteOpen(true)}
            >
              <CommandIcon />
            </Button>
          </Tooltip>
        </Example>
        <Example title="Menus and popovers">
          <DropdownMenu>
            <DropdownTrigger
              render={
                <Button variant="tertiary" trailingIcon={ChevronDownIcon}>
                  Actions
                </Button>
              }
            />
            <DropdownContent>
              <MenuItem index={0} icon={CopyIcon} label="Duplicate" shortcut="⌘D" />
              <MenuItem index={1} icon={Trash2Icon} label="Delete" destructive />
            </DropdownContent>
          </DropdownMenu>
          <Popover>
            <PopoverTrigger render={<Button variant="tertiary" />}>Rate details</PopoverTrigger>
            <PopoverContent>
              <PopoverHeader>
                <PopoverTitle>61,40 USDT</PopoverTitle>
                <PopoverDescription>
                  At 452,07 ₸ per USDT, rate of 2 December 2026.
                </PopoverDescription>
              </PopoverHeader>
            </PopoverContent>
          </Popover>
        </Example>
        <Example title="Dialogs" caption="Fluid Dialog for a task, AlertDialog to confirm.">
          <Dialog>
            <DialogTrigger render={<Button variant="secondary">Change passphrase</Button>} />
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Change passphrase</DialogTitle>
                <DialogDescription>
                  Your data is encrypted again with the new one.
                </DialogDescription>
              </DialogHeader>
              <FieldGroup className="mt-4">
                <Field>
                  <FieldLabel htmlFor="ds-new-passphrase">New passphrase</FieldLabel>
                  <Input id="ds-new-passphrase" type="password" autoComplete="new-password" />
                </Field>
              </FieldGroup>
              <DialogFooter>
                <DialogClose render={<Button variant="tertiary">Cancel</Button>} />
                <Button>Change</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <AlertDialog>
            <AlertDialogTrigger render={<Button variant="destructive" />}>
              Forget data
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Forget the data on this device?</AlertDialogTitle>
                <AlertDialogDescription>
                  The encrypted copy and the token are removed from this browser. Your ZenMoney
                  account is not touched.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction variant="destructive">Forget</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </Example>
        <Example
          title="Sheet and command menu"
          caption="The accounts panel as a sheet on narrow screens; ⌘K anywhere on this page."
        >
          <Sheet>
            <SheetTrigger render={<Button variant="tertiary" />}>Accounts</SheetTrigger>
            <SheetContent side="left" className="w-panel">
              <SheetHeader>
                <SheetTitle>Accounts</SheetTitle>
                <SheetDescription>Balance of in-balance accounts.</SheetDescription>
              </SheetHeader>
            </SheetContent>
          </Sheet>
          <Button variant="tertiary" shortcut="⌘K" onClick={() => setPaletteOpen(true)}>
            Command menu
          </Button>
          <CommandMenuDialog
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            shortcut={null}
            title="Command menu"
            description="Search for a screen or an action."
          >
            <CommandMenu items={commands}>
              <CommandMenuInput placeholder="Go to, search or run…" />
              <CommandMenuList>
                <CommandMenuEmpty>Nothing matches</CommandMenuEmpty>
              </CommandMenuList>
              <CommandMenuFooter />
            </CommandMenu>
          </CommandMenuDialog>
        </Example>
      </div>
    </Section>
  );
}

export function Primitives() {
  return (
    <>
      <Actions />
      <Inputs />
      <Navigation />
      <Feedback />
      <Overlays />
    </>
  );
}
