from app.structures.linear_search import linear_search
from app.structures.linked_list import SinglyLinkedList
from app.structures.queue import FifoQueue


def test_linear_search_is_case_insensitive_partial_and_ordered() -> None:
    values = [{"name": "Drainage Construction"}, {"name": "Health Center"}]
    assert linear_search(values, "  drain ") == [values[0]]


def test_fifo_queue() -> None:
    queue = FifoQueue(["first"])
    queue.enqueue("second")
    assert queue.peek() == "first"
    assert queue.dequeue() == "first"
    assert queue.dequeue() == "second"
    assert queue.is_empty()


def test_linked_list_preserves_chronological_order() -> None:
    updates = SinglyLinkedList([1, 2])
    updates.append(3)
    assert updates.to_list() == [1, 2, 3]
    assert updates.length() == 3

