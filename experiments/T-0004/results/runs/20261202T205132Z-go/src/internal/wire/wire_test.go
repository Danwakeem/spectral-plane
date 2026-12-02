package wire

import (
	"math"
	"testing"
)

func TestInteger(t *testing.T) {
	for in, want := range map[string]int64{
		"0": 0, "-0": 0, "7": 7, "-7": -7, "2.0": 2, "2e1": 20, "200e-2": 2, "0.0e9": 0,
		"1e30": math.MaxInt64, "1e99999999999999999999": math.MaxInt64, "99999999999999999999": math.MaxInt64,
	} {
		if got, ok := integer(in); !ok || got != want {
			t.Errorf("integer(%s) = %d, %v", in, got, ok)
		}
	}
	for _, in := range []string{"1.5", "1.0000000000000000001", "1e-1", "1e-99999999999999999999"} {
		if _, ok := integer(in); ok {
			t.Errorf("integer(%s) accepted", in)
		}
	}
}
