# Groups and Members

The Groups and Members area presents directory groups and mixed membership lists. It supports users, nested groups, and devices without forcing every member kind into the user-row shape.

## Group Rows

`GroupRow` contains the group identity, route, provider, tenant, member count, and feed. `toGroupRow` reads the Relay fragment and builds a customer-scoped route so the group page can preserve its back link and member scope.

Group columns show the provider mark and tenant, member count, and feed status. The member column can be sortable when hosted by a customer group list. Loading rows retain their ID while text and tags use the shared loading scope.

## Mixed Members

`MemberRow` extends `UserRow` with an optional `kind`, detail line, and nested-membership source. User members use the ordinary avatar and email presentation. Group members use a provider mark, while device members use a monitor icon. Both preserve the avatar-sized slot so mixed rows align.

The type column reports User, Group, or Device and can add `via <group>` for nested membership. A group has no direct customer attribution in the member list; its customer count is derived through its members. Devices and users use the ordinary customer claim presentation.

```mermaid
flowchart LR
    Group["Directory group"] --> GroupRow["GroupRow"]
    GroupRow --> GroupTable["Group table"]
    Group --> Members["MemberRow list"]
    Members --> UserMember["User member"]
    Members --> GroupMember["Nested group"]
    Members --> DeviceMember["Device member"]
    UserMember --> Customers["Customer claims"]
    DeviceMember --> Customers
    GroupMember --> Derived["Counted through members"]
```

## Provider And Feed Presentation

Provider identifiers are converted into shared provider marks. Feed identifiers are converted into user-facing tags through the Users presentation helpers. Keep these conversions at the cell boundary so row data remains provider-oriented and reusable by table and grid layouts.

## Maintenance Notes

Preserve the distinction between a group member's own record and a nested member's `via` source. Do not assign a subgroup its own customer count when the product contract derives it from members. New member kinds must define their icon, detail line, type label, and customer attribution behavior in both regular and grid cells.
