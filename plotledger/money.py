from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from .errors import DomainError


CENT = Decimal("0.01")
WHOLE_MINOR_UNIT = Decimal("1")


def parse_decimal(value, field, *, minimum=None, maximum=None, allow_zero=True):
    if isinstance(value, bool) or value is None:
        raise DomainError("INVALID_FIELD", f"{field} must be a number.")
    try:
        result = Decimal(str(value).strip())
    except (InvalidOperation, ValueError):
        raise DomainError("INVALID_FIELD", f"{field} must be a valid number.")
    if not result.is_finite():
        raise DomainError("INVALID_FIELD", f"{field} must be a finite number.")
    if minimum is not None and result < Decimal(str(minimum)):
        raise DomainError("INVALID_FIELD", f"{field} must be at least {minimum}.")
    if maximum is not None and result > Decimal(str(maximum)):
        raise DomainError("INVALID_FIELD", f"{field} must be no more than {maximum}.")
    if not allow_zero and result == 0:
        raise DomainError("INVALID_FIELD", f"{field} must be greater than zero.")
    return result


def to_minor_units(amount):
    amount = Decimal(amount)
    return int((amount * 100).quantize(WHOLE_MINOR_UNIT, rounding=ROUND_HALF_UP))


def minor_units_to_decimal(amount):
    return (Decimal(int(amount)) / 100).quantize(CENT)


def format_minor_units(amount):
    return format(minor_units_to_decimal(amount), ".2f")


def format_decimal(value):
    value = Decimal(value)
    normalized = value.normalize()
    if normalized == normalized.to_integral():
        return format(normalized, "f")
    return format(normalized, "f")


def calculate_plot_base_price_minor(area_sqft, price_per_sqft_minor):
    area = parse_decimal(area_sqft, "area_sqft", minimum="0", allow_zero=False)
    if int(price_per_sqft_minor) <= 0:
        raise DomainError("INVALID_FIELD", "price_per_sqft must be greater than zero.")
    base_price = (area * Decimal(int(price_per_sqft_minor))).quantize(
        WHOLE_MINOR_UNIT, rounding=ROUND_HALF_UP
    )
    return int(base_price)


def price_per_sqft_to_minor(value):
    price = parse_decimal(value, "price_per_sqft", minimum="0", allow_zero=False)
    return to_minor_units(price)


def percentage_amount_minor(amount_minor, percentage):
    rate = parse_decimal(percentage, "percentage", minimum="0")
    return int(
        (Decimal(int(amount_minor)) * rate / Decimal("100")).quantize(
            WHOLE_MINOR_UNIT, rounding=ROUND_HALF_UP
        )
    )


def discounted_price_minor(amount_minor, discount_percent):
    discount = parse_decimal(
        discount_percent, "discount_percent", minimum="0", maximum="100"
    )
    result = Decimal(int(amount_minor)) * (Decimal("100") - discount) / Decimal("100")
    return int(result.quantize(WHOLE_MINOR_UNIT, rounding=ROUND_HALF_UP))


def commission_amount_minor(amount_minor, rate_percent):
    rate = parse_decimal(rate_percent, "commission_rate", minimum="0", maximum="100")
    result = Decimal(int(amount_minor)) * rate / Decimal("100")
    return int(result.quantize(WHOLE_MINOR_UNIT, rounding=ROUND_HALF_UP))
