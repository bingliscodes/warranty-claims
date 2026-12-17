"""The damage labels a tech picks a damage photo's description from (design §8).

The real list (owner, 2026-12-02), which replaced placeholders such as "Wheel RF". The
API rejects any other description, but the photos.description column stays plain text,
so a retired label still loads and exports on old claims.
"""

from typing import Literal, get_args

DamageLabel = Literal[
    "Hood",
    "Roof",
    "Roof Rails",
    "Front Fender(s)",
    "Rear Quarter(s)",
    "Front Door(s)",
    "Rear Door(s)",
    "Door Edges",
    "Tailgate/Liftgate/Decklid",
    "Truck Bedside(s)",
    "Cab Corners (Trucks)",
    "Rocker Panel",
    "Wheel Cosmetic/Curb Rash",
    "Wheel Bent",
    "Wheel Remanufacturing",
    "Windshield",
    "Interior",
]


# The same labels as a tuple, for sending to the phone: ("Hood", "Roof", ...).
DAMAGE_LABELS: tuple[str, ...] = get_args(DamageLabel)
