from collections.abc import Iterator
from typing import Generic, TypeVar

T = TypeVar("T")


class _Node(Generic[T]):
    def __init__(self, value: T) -> None:
        self.value = value
        self.next: _Node[T] | None = None


class SinglyLinkedList(Generic[T]):
    """Chronological project updates; appending makes the newest update the tail."""

    def __init__(self, values: list[T] | None = None) -> None:
        self.head: _Node[T] | None = None
        self.tail: _Node[T] | None = None
        self._length = 0
        for value in values or []:
            self.append(value)

    def append(self, value: T) -> None:
        node = _Node(value)
        if self.tail is None:
            self.head = self.tail = node
        else:
            self.tail.next = node
            self.tail = node
        self._length += 1

    def length(self) -> int:
        return self._length

    def to_list(self) -> list[T]:
        return list(self)

    def __iter__(self) -> Iterator[T]:
        current = self.head
        while current is not None:
            yield current.value
            current = current.next

