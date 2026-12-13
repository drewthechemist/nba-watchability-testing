import io,json,unittest
from unittest.mock import patch
import api_admission as a
class AdmissionTests(unittest.TestCase):
    def setUp(self):
        self.env=patch.dict("os.environ",{"HOOP_ANON_JWT":"test","HOOP_BUDGET_SECRET":"test"},clear=True)
        self.env.start()
        self.addCleanup(self.env.stop)
    def test_denied_then_admitted(self):
        with patch.object(a.urllib.request,"urlopen",side_effect=[io.BytesIO(b'{"admitted":false}'),io.BytesIO(b'{"admitted":true}')]) as send,patch.object(a.time,"sleep") as sleep:
            a.admit()
            self.assertEqual(send.call_count,2)
            self.assertEqual(sleep.call_count,1)
            for call in send.call_args_list:
                self.assertEqual(call.args[0].full_url,a.URL)
                self.assertEqual(call.args[0].get_method(),"POST")
                self.assertIsNone(call.args[0].data)
    def test_invalid_response(self):
        for body in [{"admitted":1},{"admitted":0},{"admitted":True,"extra":1},None]:
            with patch.object(a.urllib.request,"urlopen",return_value=io.BytesIO(json.dumps(body).encode())):
                with self.assertRaises(RuntimeError):a.admit()
    def test_missing_secret(self):
        with patch.dict("os.environ",{},clear=True),patch.object(a.urllib.request,"urlopen") as send:
            with self.assertRaises(RuntimeError):a.admit()
            send.assert_not_called()
    def test_timeout_and_network_failure(self):
        with patch.object(a.urllib.request,"urlopen") as send:
            with self.assertRaises(RuntimeError):a.admit(timeout=0)
            send.assert_not_called()
        with patch.object(a.urllib.request,"urlopen",side_effect=OSError("network")):
            with self.assertRaises(OSError):a.admit()
if __name__=="__main__":unittest.main()
