# Bridge Builder — guide for the agent

Not copied into the workbench. Output of the package after `role bridge-builder` and after an update of the role.

## After `role bridge-builder`

The package has created the role and the build tools. CONTEXT.md is unchanged.

1. In CONTEXT.md in the workbench root, open the table under `## Roles`. If a line there already points to `Workbench/Roles/BridgeBuilder/SYSTEM.md`: do nothing. Otherwise insert this line as the last line of the table, verbatim:

| Bridge Builder | "Bridge Builder", "I want to get at [product]", "connect me to [product]", "hook up [product]", "can Claude access [product]", "I want to use [product] in Claude", "grab something from [product] for me", "put something into [product] for me", or context: someone wants Claude to access a cloud program/SaaS (Trello, Google Sheets, accounting tool …) during the conversation — read data from it or create/enter something in it when they ask Claude — without programming themselves, OR extend/change an existing connection ("can it also", "it should also"). NOT here: background automations that run on their own ("as soon as X, then Y", "every morning automatically") — that's an automation/n8n topic the Bridge Builder doesn't build. | [[Workbench/Roles/BridgeBuilder/SYSTEM.md]] |

2. Sentence to the user, address form per CONTEXT.md:

> The Bridge Builder is set up. Start with a sentence like "I want to get at [program]", for example Trello, Google Sheets or the accounting program.

Nothing else in the chat: no file list, no paths, no technical terms.

## After an update of the role

Applies only if the update has updated the role, in mode ADD too.

If the table under `## Roles` in CONTEXT.md contains this line verbatim:

| Bridge Builder | "Bridge Builder", "I want to get at [product]", "connect me to [product]", "hook up [product]", "can Claude access [product]", "I want to use [product] in Claude", "grab something from [product] for me", "put something into [product] for me", or context: someone wants Claude to access a cloud program/SaaS (Trello, Google Sheets, accounting tool …) during the conversation — read data from it or create/enter something in it when they ask Claude — without programming themselves, OR extend/change an existing connection ("can it also", "it should also"). NOT here: background automations that run on their own ("as soon as X, then Y", "every morning automatically") — that's an automation/n8n topic the Bridge Builder (v1) doesn't build. | [[Workbench/Roles/BridgeBuilder/SYSTEM.md]] |

then replace this line with the following, verbatim:

| Bridge Builder | "Bridge Builder", "I want to get at [product]", "connect me to [product]", "hook up [product]", "can Claude access [product]", "I want to use [product] in Claude", "grab something from [product] for me", "put something into [product] for me", or context: someone wants Claude to access a cloud program/SaaS (Trello, Google Sheets, accounting tool …) during the conversation — read data from it or create/enter something in it when they ask Claude — without programming themselves, OR extend/change an existing connection ("can it also", "it should also"). NOT here: background automations that run on their own ("as soon as X, then Y", "every morning automatically") — that's an automation/n8n topic the Bridge Builder doesn't build. | [[Workbench/Roles/BridgeBuilder/SYSTEM.md]] |

If the old line is not there verbatim (own version, different text, no line): change nothing, mention nothing.
