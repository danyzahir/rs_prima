package domain

const (
	CounterOne = "Loket 1"
	CounterTwo = "Loket 2"
)

func ValidCounterNumber(value string) bool {
	return value == CounterOne || value == CounterTwo
}
