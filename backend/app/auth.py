import hashlib
import hmac
import secrets


SCRYPT_N = 1 << 14
SCRYPT_R = 8
SCRYPT_P = 1
PASSWORD_SALT_BYTES = 16
PASSWORD_DERIVED_BYTES = 64


def hash_password(password: str) -> str:
    if not password or len(password) > 1024:
        raise ValueError("Password must contain between 1 and 1024 characters")

    salt = secrets.token_bytes(PASSWORD_SALT_BYTES)
    derived_key = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=PASSWORD_DERIVED_BYTES,
    )
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt.hex()}${derived_key.hex()}"


def verify_password(password: str, encoded_hash: str) -> bool:
    try:
        algorithm, n, r, p, salt_hex, key_hex = encoded_hash.split("$")
        if (
            algorithm != "scrypt"
            or int(n) != SCRYPT_N
            or int(r) != SCRYPT_R
            or int(p) != SCRYPT_P
        ):
            return False

        salt = bytes.fromhex(salt_hex)
        expected_key = bytes.fromhex(key_hex)
        if (
            len(salt) != PASSWORD_SALT_BYTES
            or len(expected_key) != PASSWORD_DERIVED_BYTES
            or len(password) > 1024
        ):
            return False

        actual_key = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=SCRYPT_N,
            r=SCRYPT_R,
            p=SCRYPT_P,
            dklen=PASSWORD_DERIVED_BYTES,
        )
        return hmac.compare_digest(actual_key, expected_key)
    except (AttributeError, TypeError, ValueError):
        return False


def hash_session_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session_token() -> str:
    return secrets.token_urlsafe(32)
