class DomainError(Exception):
    """A validation or business-rule failure safe to return to a local API caller."""

    def __init__(self, code, message, status=400, details=None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.details = details or {}
