"""Authentication service layer for user management and credential verification."""

import os

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import get_password_hash, verify_password
from app.models.user import User
from app.schemas.auth import UserRegister


class AuthService:
    """Encapsulates user authentication, registration, and persistence logic."""

    @staticmethod
    def get_by_email(db: Session, email: str) -> User | None:
        """Query user by email address."""
        stmt = select(User).where(User.email == email.lower().strip())
        return db.scalars(stmt).first()

    @staticmethod
    def get_by_id(db: Session, user_id: int) -> User | None:
        """Query user by primary key ID."""
        return db.get(User, user_id)

    @classmethod
    def register(cls, db: Session, data: UserRegister) -> User:
        """Register a new platform user."""
        email = data.email.lower().strip()
        existing = cls.get_by_email(db, email)
        if existing:
            raise ValueError(f"User with email '{email}' already exists.")

        user = User(
            email=email,
            hashed_password=get_password_hash(data.password),
            full_name=data.full_name.strip(),
            role=data.role,
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user

    @classmethod
    def authenticate(cls, db: Session, email: str, password: str) -> User | None:
        """Authenticate user with email and plain password."""
        user = cls.get_by_email(db, email)
        if not user or not user.is_active:
            return None
        if not verify_password(password, user.hashed_password):
            return None
        return user

    @classmethod
    def seed_default_admin(
        cls,
        db: Session,
        password: str | None = None,
        email: str = "admin@datapulse.io",
    ) -> User:
        """Seed an initial platform administrator when password is provided."""
        admin_email = email.lower().strip()
        user = cls.get_by_email(db, admin_email)
        if not user:
            seed_password = (
                password or os.getenv("DATAPULSE_SEED_ADMIN_PASSWORD", "")
            ).strip()
            if not seed_password:
                raise ValueError(
                    "DATAPULSE_SEED_ADMIN_PASSWORD must be set to seed an admin."
                )
            user = User(
                email=admin_email,
                hashed_password=get_password_hash(seed_password),
                full_name="Principal Architect",
                role="admin",
                is_active=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)
        return user
