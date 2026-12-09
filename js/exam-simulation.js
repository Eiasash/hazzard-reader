/* A sitting is a frozen, ordered attempt. Normal answers change only on submit. */
window.HazzardSimulation = (() => {
  const KEY='hazzard-exam-simulation-v1';
  const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const stamp=n=>Number.isFinite(n)&&n>=0;
  const idOK=id=>/^mcq-[a-f0-9]{24}$/.test(id);
  // BEGIN GENERATED BASIC SITTINGS
  const BASIC_SITTINGS = {"2026-Jun-Basic":["mcq-4c5e3d0b0dc72c3a12baa7a7","mcq-2fdd846e83242323d98210d5","mcq-a106c2e93b7ced5d12e16004","mcq-8e48e83c0431ef1068a73da5","mcq-333c6cc4d497b022ec3bf4c1","mcq-00447e6d3dddf948ba023322","mcq-4bd44c1b63181235607f0841","mcq-e43d0fa9a584161a9b6e8a68","mcq-2da4c054f7061a52e843c385","mcq-a542a3a627e208dabd1e6265","mcq-1524e05c07475dd26f840cbe","mcq-3906ed2ba944bc31f884ba0c","mcq-2375b0f8bb50a6874cdcb40d","mcq-dfc6865b46f8f70ea32d00cb","mcq-584a3091801f4b8f87c4f086","mcq-26ba0a6e4969ec4edfbd0987","mcq-9dcabfcf87a03b3d498fce3d","mcq-e53fe32921107e7f9d4490f5","mcq-e138ae4c54e9bc2b8f8c2a9d","mcq-0dd3353be9d7e981544cb1cf","mcq-10f0de0773043fed8129feaf","mcq-20ec42c28a8afefb8a0ba9b1","mcq-50913261c9d08f2875dc46ce","mcq-c67df43fb4f95364375f911d","mcq-05fcd2cc3d52e4ec75c5cf4b","mcq-dd85189b9b4331793e4d5fdc","mcq-535b7272267f485ef68e8cac","mcq-632ba530eb4611e16d60adfe","mcq-b9e9379a1932f5609365e505","mcq-102e4ab82b9fd8d644e4dbbb","mcq-fe0fe26539d3780822b8f018","mcq-67b58c64de5c252f84b040af","mcq-34b4e39adec6e653936a4380","mcq-951c823a478f4026c20d4bad","mcq-cb821058a8ec2093841fd0cb","mcq-6512e0a92fe1fe2be71f47ee","mcq-25bc482e2e15dfa244621080","mcq-9f480bcc831187d54db7aa64","mcq-4c92ab23f4ca6e471480cf69","mcq-b14f606286b7110d9c822ade","mcq-6885558109e8e77f5cee7a87","mcq-b51ad3fe1826ffb8741047b1","mcq-892f3ac99385c931f627310d","mcq-c6b6b0376463f87b97f47931","mcq-e1593b4c91f0875d66348128","mcq-ecd64ab60c729ac9474151bc","mcq-79f5aabcf9100a6621351cea","mcq-9cd512aa5d4da9861ca5104a","mcq-2c6e1f31c4d665fa00c72e98","mcq-722507b469ee330def4732a6","mcq-614440aa6ac525d6d42ed6f2","mcq-3c902dfe8cf32cf96518b8b1","mcq-26395cd7bc1ac5981b1b7da5","mcq-c74de0a0c671ce548b7cd01d","mcq-1a35ec921b0a54fb337bf6ae","mcq-5df16a1d0d61c7ad67f08df6","mcq-4c7f1796411e5742b15b4aea","mcq-eccca84830066af8dba63fda","mcq-37b56e13ad45cb6e9d57eec9","mcq-5aff8ef3237b31ebc14818a4","mcq-804b6ad2cccaa569c0b6acaf","mcq-4ec2512c26a7775166980a4b","mcq-180704b480f1812b1672abc2","mcq-ec5cbb9f7b28b3e7733522d9","mcq-a27bfbe9359d6d1da40dbdc6","mcq-f065ded45c3214b7bc02b061","mcq-f2767b550997768d287f7738","mcq-6391efa1061274125cfe4d1b","mcq-042c42b64a6aa877df1f6c7b","mcq-227a6daa38612e9f01223419","mcq-4f72edde12c83ecaea816428","mcq-bbf366bf4045abbb79de704d","mcq-a1dae018a6c6f55cc5b317e8","mcq-36c1dda6663cb9192906f6ae","mcq-c422e711b9b76e815a130a7a","mcq-1003c2e78dcf195a31c9d5a2","mcq-5cc3bcb961bbfb9897e8af66","mcq-7049069651d5b4f5ebce9c85","mcq-50371b2acb85b22aca082547","mcq-6394b74a1a69f2de3bcda7b2","mcq-c8b02247f79a908e51cd5f6b","mcq-969d468917902ea022b54f50","mcq-704a1bc1d1352115cfd1c494","mcq-f7b82a0ad50cab63832650a2","mcq-b057a2ce63d661c48b469edf","mcq-a84c59a354c18de39d822ccd","mcq-d06be14df3b5c357b755243d","mcq-37ef49b08af5012046c10790","mcq-9976242ecf825d241593f4bd","mcq-547eebb19117759411a47609","mcq-dd8d86a52ab0a199b770a4f2","mcq-5323c51583402673a5d61738","mcq-7fbd59a824fc038d8fdb2a37","mcq-92f1bc01da4974c018371e81","mcq-8ceb825522dee040d6bc0a79","mcq-f236daa600ddb2c31e2d699f","mcq-1eb064d03b4a7940c7ca9ab5","mcq-be0342d1614ce894a9a67d87","mcq-c0958b48b6b8fb43106b759b","mcq-dc6cb801b618efb366d202a9","mcq-ed2a0da2f8ae215035e5f7ec","mcq-987cf6b109f3fe9f8d976b83","mcq-169ad641559c80a2d32e67e4","mcq-ab8aa14b6cb35dc299bb7f20","mcq-91f72ce8dc3f8783fbe035a9","mcq-b0d89d8a46116a81fe73db67","mcq-08ad58cb588514eb5cb52bcb","mcq-05325a83dcf1494486f1b6d1","mcq-cfd98ef908bbf2b458fbb15a","mcq-e4d4cdf5ba8492cf53bbcc39","mcq-29b94bc724f6421fbec55cec","mcq-31ec977cb2495b73a5590d00","mcq-fd83624f98f072b4ab4ae5a9","mcq-76c6fc011173e3943b9fbd22","mcq-3a4fe19958392ba99c0e9130","mcq-6a914458cacf7c8f2fe7390b","mcq-ff165e579599efa7428a1709","mcq-891ca11c27d0cfbbf3df0573","mcq-7400870fc10d03a49c2e9070","mcq-e6d6420b691851636cc8a9ac","mcq-9bc7ff98319ad08c34d203e7","mcq-dd8a6916acbe8fc57738d783","mcq-46adf59b2d4bb0b09587a2b3","mcq-1a4e979963aa66178e69cf90","mcq-39050283680c77548f117011","mcq-2d103bb25f66fd57f375f554","mcq-b27745db83833fabd6c33b85","mcq-81e4d8927f1ecf0631f09377","mcq-313c055dd99194f3657961dc","mcq-354d74ff31d21666ea940f05","mcq-d8222a690714331a4dd2ad76","mcq-869bbb108abf4eef1f067b9f","mcq-893fbf6412a4368d0ddb5607","mcq-2784f21c9ce37ffb19273f5d","mcq-4ceb1bbc94ee937405d5172a","mcq-3e1cf137417f803d9cf2d20d","mcq-aaf51ceb70488796bdcb790d","mcq-ee6477061bffbce186548a21","mcq-f6b1235fad552c0a632e1a78","mcq-2e6edcd872d337889103d051","mcq-dd3ca4e7f3e974c9a3ac3e3f","mcq-c96713ba8e876d7476240659","mcq-95d11526a0e907c4a8a6c4ab","mcq-2f108a771e027a49d0986f2e","mcq-550fdfd2885a7718c788d9b9","mcq-235a744b6fd4b73d0c43befc","mcq-538cb2dab0c6ea72540a81e9","mcq-5ff4df56a8c2b8966849ba4b","mcq-79201e3cb138819edd15513d","mcq-fad034956fd71425a16d52ea"],"2025-Jun-Basic":["mcq-be42dc9ffed6104e5fdedf88","mcq-f6a934085589d01c76d9730c","mcq-379839aaebec0e3a1494bbd7","mcq-c6d5d418c0657e5ffa7923f3","mcq-68050a5cca6b5c86ca5a1754","mcq-a9564119e3f03b2dcc342926","mcq-aa5c10df9c19aad52cd3cfa8","mcq-dbb934b7ace8c448489dcf01","mcq-d2ff40cf73dadddd2214f235","mcq-67b7012b2c6b8397c06e1497","mcq-7a90308e12b3ad9cc1b6f81a","mcq-60d358f39722f9df5a3990cc","mcq-ff5dff1131122d86e4378271","mcq-899b765d3570c519f87c4cd6","mcq-be30faa89f4f223edef3ac59","mcq-c9d51b9f2f9b51f0a157938b","mcq-ebb48fc2c1941aee8ce92d21","mcq-120672035ba2e91f922d8ff3","mcq-e3d703443b76b9de6cb9b9b3","mcq-c35e64bb9f1ba0dc91fc878d","mcq-bda874582d05d3ff86418724","mcq-65b34859cab672fc287d6c20","mcq-427dd5d1617e80e5e1500067","mcq-70ad7b8acd5368cde6d6a062","mcq-403fd909d8963b5766ac33df","mcq-ca570710752bad38efb708ba","mcq-60e7630654ad0fc27ec35f4e","mcq-1d48795cfd7c82a0d2603459","mcq-02207f011b9ce911fa8d7efa","mcq-08d1f5a8c0d9c28af969b1a0","mcq-e7a9b86ecadd6d67e6f524b1","mcq-2123175e42ed252688cfa361","mcq-6b6488b782c2b2fe03cb2ac8","mcq-b636980ea067e5dc8b2d57c5","mcq-0e047bf953f0e6f426a35fb0","mcq-9314de1137fde9d2d0386670","mcq-a5af01dd00d786e51c85ce5b","mcq-caa086c8705cdeb3606c5536","mcq-18b0ad7f9e472a626caf7cbe","mcq-9fd9a6436651576bca84dab2","mcq-bd1708e17c9f1da9803d8051","mcq-3929e741ee0d01c333a58865","mcq-56a930970c2bcf04fdd39deb","mcq-4521ba287fc28c4115f1d742","mcq-811bbe2e4f19b983c1f44c2d","mcq-28f16301f638acf0121222dd","mcq-c42934955cd7ee9c0f7b5a69","mcq-ca4ef9243406c07cf8276806","mcq-5243aa556e0d2320e60b280e","mcq-372ee0c239b0866b869ae17a","mcq-0e7c860e8f2e9076d408c9f1","mcq-347194b95c71c6d4fcbb34f4","mcq-ba95508abaa2e8c6c5b63ba6","mcq-2e7dd4430690d60bc89b80f4","mcq-6593d3a8fd894eded1a95488","mcq-b6e0367710cf1836980a73db","mcq-8d11851067332e73d676c0a9","mcq-cb2418301a941a2746f83dca","mcq-c96af8d727732c9078673e23","mcq-10163f2b99f5abe875d7d917","mcq-4bec111cf773419535c13cb7","mcq-57c893ac288cd17663b1e3c3","mcq-8b2cfa55422f88f802142d29","mcq-592ed9671a2804086a3079b9","mcq-d6cc2532e17ec18447c17651","mcq-30f0309dc8329f9569c19e59","mcq-6b33c388396f05e09b68141c","mcq-755606bb446afd8eb85ee844","mcq-80f153dd89506d38a83cdd6b","mcq-2a3ea14e94c9dbd28fcf1c08","mcq-4c3fda6b97055d09bfccf60c","mcq-2bf17228f99344b4887b156b","mcq-dfd19ed053a8fd2e83f6dd49","mcq-0cd20cd280f46d0acf25449c","mcq-62e56f371adcced9c24300a2","mcq-c248e85aeb9a0ac89190125f","mcq-1f85de60d97070cafa120390","mcq-f2448541fe026f7c28b9ebe5","mcq-17e66840ae11bd49e4b668cf","mcq-1bbe7663ed422d20fc60e429","mcq-d3016371143763c986f9973c","mcq-7c399ddd1ed048f9ccb52dbf","mcq-220af0ce42a5a8e6b5aa8ccc","mcq-2d928ababba95770cc9cd5c7","mcq-803bd75b3c3a8ecbbb228d97","mcq-f9ddad4ce7003ed68fcf7bd8","mcq-911d970243b87dbe2fe1c675","mcq-44ea7b7d5de2b617e3e9bfed","mcq-f4c9254576a742f22bfe7d34","mcq-72a9aa156cbc5b8eae1840a9","mcq-7425037b62dd263eb00a7790","mcq-78efef2ee60d19f031350bbc","mcq-0e6d84b15f6cc59dec2289b4","mcq-e494106a09620abcbc2a7e06","mcq-4b4661426332a286351b76b3","mcq-e5b559956f7d5143d12a8b45","mcq-57e9758f76f4b86d937420c0","mcq-b0830837aa5b57c0f1e2f3e2","mcq-531c47b20663cad65778d880","mcq-65f5eec19ad7458727bceca1","mcq-356a725ed4d5740e9dda54d3","mcq-5d5e6bceb2d9ff0127364f73","mcq-904f270b9ec501a587e9861b","mcq-9bddccff96cb66a3829e208c","mcq-2dec739bd9d3b24028f380a4","mcq-d633ec797eeffa4731d308c6","mcq-d3d6c26e0d495cd5b61653e7","mcq-2da83a695fa3bbab96638b5c","mcq-f32d9fb1734647649c885c9b","mcq-2b3c688b819a97deb4fefcf6","mcq-d75a307e471d0d03bd330fc5","mcq-b2542a05496f3c5c65789a5f","mcq-3f128545fc43247949026d44","mcq-8ba8e74d5c20b2a454883a8e","mcq-5a3f7ae1a23329873b4b243a","mcq-9f445759f0fb24592f780558","mcq-ec84dec372f58abc0a8594d6","mcq-cb89f90016ad0e9c97dcff99","mcq-86b262840f3c7de29023078e","mcq-84e06ede8812b083fb7a09a9","mcq-4c63596ac17af5fe30a92887","mcq-474c586de9e8dcfbda4ad496","mcq-fedd8966ed942284ce8ca48d","mcq-dffd76e21eb073a03b58b671","mcq-dacde8cbbb9ea6dd5829baf2","mcq-a404384acf5a3f4a03d0ef23","mcq-9a0eec1f9659eda83a93a932","mcq-125cbe852f9fa44d57dadc49","mcq-eed40e276ad22b382dff9e64","mcq-1b30d64df3b512d3c86507d0","mcq-a048ac58a4684acecde15357","mcq-650b82d5eabb65bc0e75f6ac","mcq-39946414e0773be4fb99f910","mcq-de92a386e0ddf092e78f5d24","mcq-ff76bcabb8895e106bbaed7b","mcq-1fde009618dd32afd7dc7b73","mcq-db4e8050ad93439ad1ce865f","mcq-c371717d44119358c9948299","mcq-9e63da5fcde5c0cf271d6f73","mcq-ac78425d31aff77f8821da4d","mcq-0aa5f686e3b59340f14db1f7","mcq-9cf3a3d46c26e13809d224e1","mcq-8d25a66a3df7ec66e248a685","mcq-b2378c344ed1bd7ea7a2ff1e","mcq-1c457e2c35edb938216dfc20","mcq-c98a0830e2080f25da25a8b0","mcq-5f8104158e7aebcbaeb7fd62","mcq-5e224d34c3d2b7e3865cd3c8","mcq-777d91eb7840ca302219d066","mcq-12756b62471793b4a810acc0"],"2024-Sep-Basic":["mcq-ff953c4f5cde2966a8ac98cc","mcq-f2071d46927ab12d9f43632b","mcq-7444d692ff82667f2d542ca2","mcq-9fd00abfaa6396324e34c1d1","mcq-63bf3798074f1dec36283b45","mcq-729fbafd5c19ea7d160566e7","mcq-cdc9bd78706bb7538460a9ec","mcq-03212a29c6c5136df49162da","mcq-b83da14732e3306ed9970cce","mcq-68133d1fcd7810143b5b5659","mcq-765f7737231c2578f2a85a38","mcq-f29bfd95e2f83369c82a4b34","mcq-3e123a9bd8bb77dc77805cf5","mcq-14024c36301bd94117cfdcb6","mcq-e571d83442c0d0404eb7e495","mcq-da57058ee45d9336a52750e4","mcq-7e4990226f4077abd0308485","mcq-e3a98b6ee3b58c73a12e6ed4","mcq-a95e9c5ca09aca36f108c948","mcq-3e9b544b729728bac5b28c1c","mcq-2f9b0a4a271f750ea9bfb769","mcq-01cdc59c55369cf2a42ea5c5","mcq-300e85c3df241e45f364fa87","mcq-639704ca0a2e07b231f57fca","mcq-db4fae1b49abb4c1cb9d0127","mcq-21da5c61dfcebe5d355fab8f","mcq-ef2bb73ec06eb89fbd6291e8","mcq-e04066f84a3a95a8b9aab699","mcq-fb7008659f533ecc9b813801","mcq-db9b505b636e803c1bb580ce","mcq-92095288eae48f2eb7420b46","mcq-5499a1a5873a040ffca8d896","mcq-f94957c688e051f74a5dd7d3","mcq-eebcff8ec2efad1443c4bb06","mcq-53129c84f608ac807da5bc14","mcq-de35ec8f8613614fad033467","mcq-ff32d387904a513e1d0cd5a1","mcq-e72e8a76b8db84bd613defc5","mcq-e2505429368dfde81cea15ac","mcq-dc0464bd4d984c0b0a739fe8","mcq-e761fdbaf9a3e692c91a5d37","mcq-127a926990dd25ce35544cb7","mcq-54abfb3201d262c46e1c4f83","mcq-9d2304f27d614fa4907fbfd2","mcq-f705217fdbb945bd5ee28a3c","mcq-dc7ff82449b55e43a32f82c6","mcq-3743629a1b555477421d2cd9","mcq-f8e2b002ef51e8ed9620074a","mcq-3b316d09c1a5d91bc326475c","mcq-3452f8f6cfd764cc9e8162f6","mcq-af57ecd77b2b3894df010e23","mcq-4e388b7f6e0adb26bcb83894","mcq-38a0f8377b35636e2cfe5319","mcq-345208681a53f5565b36e6b5","mcq-d70f2a703a025f91d3f9a0c2","mcq-4c92bbd3cca86626e195a256","mcq-7f8661f001992e760b345025","mcq-a02930b506592f438ff8cb02","mcq-c52415f4d7c73e695361110a","mcq-d6f42ab8d1be3a2ddc5790b8","mcq-f7dd1def9d494cc738077131","mcq-6b8ad9219ef01f065f26f949","mcq-08422871dc127dcc0309a5da","mcq-db66212cedd8f17c624ba1ed","mcq-59f85952926fe582c920abfa","mcq-a1aa8dc766d2c3afb2e30713","mcq-90d840a5077cb2840fbdba04","mcq-5db8763148c6144657ed06fc","mcq-2035d983cbbeddc401646b0e","mcq-a48ff09dba8d7490a501c290","mcq-c2279ef45642c96c7994044f","mcq-dd417a7bb5968ba747380bb0","mcq-e8a56f26a86525647deb9581","mcq-5461c18463aace56c08459fe","mcq-eb1d5bba9a6717079d54d5d1","mcq-16cdb9d2de9f736383dda397","mcq-3cb7ddba4d5a84d56620fbae","mcq-e5e171a0f9f64094a50ab544","mcq-6830feff40ac5bbc0903e834","mcq-ea02383bbc4243f1efda6af0","mcq-dac49a0a832949e5496bfde8","mcq-3f018bbcbb31f1f29b15dfb4","mcq-9bbc0fdb792de2dfb28c9eb8","mcq-d9bbf859bdecffecf6be2702","mcq-65f1b2348078e99a77093d23","mcq-8967c8cfe2bde76fda19ff30","mcq-089f5e7bee6ff0439beb7058","mcq-b68a3e95e9873facb2f5f6cc","mcq-e0b0fade0816cdb5edd41071","mcq-64640bac662198d1ca08d8b2","mcq-7b26cdc007e22b5187d35b3b","mcq-e8ffe5e4732e7d63293662ad","mcq-98debcd301b2d91929e937da","mcq-4641bad3c4f4169ea022ed51","mcq-533583412fa06778cad38886","mcq-0102d7d6e5b1cbbe232c2184","mcq-a71b7ae51235fd1aa80e4961","mcq-084128e675755a60218e946b","mcq-22e94436a9815853eed097a3","mcq-5e5cd34f012ab932c14a4736","mcq-92fb4b43790e0815a2591e91","mcq-e6b32829d8c3b1067f988737","mcq-41b1a62b093c33f3da636fb4","mcq-73c9baa6d74aee065ba7d780","mcq-323e92a2126ab3d3f07e4a16","mcq-793367a8fd9c2abcdc069ad6","mcq-99459c812e2b52319571977f","mcq-8432a911588b7f8c2a392455","mcq-9c45c2dfe9afcd77d15bccc5","mcq-6655a23a9c4d6fc4c36f3cf9","mcq-99f116fb26b48e73ef681993","mcq-198ab646e7008a77fe305c2e","mcq-78e0bbcea65b6268cdc5f630","mcq-1ade57bc957d104c8ae1d092","mcq-6106e05466de68c93c2de399","mcq-54855672e06bbe4e0da24eee","mcq-4951f5b9e67db85f0a9ae213","mcq-e4f6a2e7ba1bf02a38cca6c6","mcq-5e0d865396bef443de4396cf","mcq-f7153b9addb77b1c5fd37ae0","mcq-4b717572a8eb2c78eaf31d00","mcq-ba7b8c206bebd10cd84cf627","mcq-13523c30343d2366ceefd494","mcq-7e961f062547277f53c29f2e","mcq-116b6d95fc7148bc9c1ae24b","mcq-b1a0508fd1512ba91b4e12d4","mcq-49f4f88ebfc9a6a8c45bfc43","mcq-8fc278ae8ded616197869d2e","mcq-842d3e1ee5c32df82a7895ae","mcq-fd62ae6e9175c023e5245b39","mcq-6773688c3c44df05d7ecb0b5","mcq-36b2081a17bce603a66607e3","mcq-ad5e40222d6e98cf8f064436","mcq-64093ba091c33962019fbf0d","mcq-6532276e55096c3ac357c40b","mcq-29cea06ed47e0ce87e53113e","mcq-c10d7a955fd917f1b3791c4b","mcq-a38c34c51c5e040a331dd488","mcq-94ca023ca886f4441d3756ee","mcq-7884b93c164e119c34fa0ca5","mcq-97172bb8c8b5a1c13361eeb3","mcq-df3b761306806f04766f9120","mcq-ca9751d3f6b173e4c9ea6fad","mcq-2cf219f745c2137c537e9179","mcq-4ad821566fb38aba47438d71","mcq-45eff043a55077b0ea1711e5","mcq-2fe2599fffb8850de97c2d42","mcq-0a94c635538a0903727ed35c","mcq-86e71dd2f3bd67c3beac3b96","mcq-590fd27e073f24bf2d056d2b"],"2024-May-Basic":["mcq-f603c1f000f2b50035e3edce","mcq-3877d8bf6c827ba155cc74d5","mcq-a4e3d6ba430e0534aff9d3e6","mcq-2424f3d42a504ae0a13087cd","mcq-8ebd24e88685391b550381e3","mcq-2816a676311ac49e2dafcfb5","mcq-69627e46d0dee853a8d53e0e","mcq-3e85381471c86c4427c12e34","mcq-0b3a1e91eb40ee076419243b","mcq-274382e2c38144a8f8c22a15","mcq-a6c338a57828b765465f7cbf","mcq-834756aabc08598d8f45a7f5","mcq-f50f078f4e52cacdf4dd1730","mcq-38f357fdf35289d175b07a3e","mcq-2420c29631c2ef60e0dcfac5","mcq-92a6c079601ca0714a4342c5","mcq-72e468cf141dda15964157c9","mcq-e093e5a4b6fbeef11a52e246","mcq-81abf0ac32298245ce5a44eb","mcq-93e0cbe108de9a8412f0af06","mcq-86d32add6a699a7f5fa6ff43","mcq-7f71419177e54d446b41de5d","mcq-34619531f641d311ae985624","mcq-73208d3bcb5312abed0b44aa","mcq-84574748534649bfe7575675","mcq-58ac2b29058e672521531e55","mcq-2cae81434ec4479d828221ef","mcq-122d9fc74517c768b3d882c2","mcq-94046bbc8c7e9ec313c279d7","mcq-c58814aafe2a948f65c12bd7","mcq-bdc90ebe3c1c31ceaf06284d","mcq-8d483913bdc5a9afe5b428bb","mcq-99b3495842400fac1e566ca7","mcq-f297a4ae2b83c4e68890a250","mcq-d59bcda0cc381a35cc3134db","mcq-5967f5970f29d909cde6fe19","mcq-66ccc4806be30db38956eb5f","mcq-10be7c951b2f4755be8289f0","mcq-853f055b351088b453cad3a1","mcq-b0f7ab1d00cb03ea73d29af6","mcq-16df878cdfb1631a3395a00d","mcq-beb6eeb9a6b97998b481179e","mcq-20e54ddaf7f4529fefdbae47","mcq-eb4176cd70d5d177aafe8cc6","mcq-edd8a3bd4e1d30138e1e61de","mcq-23789e6a7328c5cff1a43570","mcq-1e0a386f06ead1859e01f5c4","mcq-d0fbd7b7469793665d39657d","mcq-8d91e921a4f3e6b38cc30ba0","mcq-a107f1d68006598cfe6fe356","mcq-61c1dacfc6182349c975f40d","mcq-7c8fa25ec27c548ea01bc678","mcq-9ae66d685bd288df1e1dae42","mcq-d50163430af0b0650aca37fe","mcq-f7f1da57f641c281b8dd1d40","mcq-551b3101ea16a79edb40dc20","mcq-14a74b272deb47e84ad4ed44","mcq-cfab57b8fd5040313f58e263","mcq-66fec28ab46cb543ad7d9cf3","mcq-02bd4d5ac321fb03ca1d5e62","mcq-991b3e62e78d2629cd03bad6","mcq-441ff6c6aea9f3c3b5d0348a","mcq-f6a71ecfcb071e0bd0b70bca","mcq-93ccedd90799481334f485da","mcq-92187e5ab10d4fe7ecd14771","mcq-18490c5933b53a866c445587","mcq-48a5d49ae2033ae5ac32e7a1","mcq-e2d127b4b2b341b7154a9425","mcq-ce5e6c2fec8b48bc7e0444b6","mcq-e1679665a965ea90eade835b","mcq-6983d574baa602f3d7b1fc45","mcq-fd46d1f8dfade18bbb3c4376","mcq-b9c4a66523aee26652ec01e3","mcq-50ec9e1a09b76ec99af22266","mcq-8c8695c6e0e9292f086c2501","mcq-ab246d8a80dcfd2a5a047994","mcq-04041334b8bb59711f917744","mcq-57825e4b2e4819d0b41d9393","mcq-f37f1403dad31e7fe082843a","mcq-4ea0e38022bf9d5645f8e014","mcq-39fad91c5b4510f05efdb072","mcq-e99c30e151c2dfdafec0020e","mcq-5f192d8d33ffd433758e1fc3","mcq-a4591cf08e389264496b6571","mcq-d7ef5d7a467c8ade6436f4f5","mcq-ece2bd90f12d03c630b999f9","mcq-dfce84d3a202c484afe8b6bc","mcq-50a8d3094541c315ba9859cf","mcq-df7cdf261f46a089b090d1a5","mcq-06bc1c4a093014e7bcb4f943","mcq-2d266bac558345e208370988","mcq-c2ee36b048f810572296abfe","mcq-172d42c25d100b9c49976bb4","mcq-b279e83e228404a30ed965fe","mcq-d1250479506c48ee2bf3b920","mcq-b002fbac7995c3f45565f22f","mcq-5e44f7b9b75a76f17420c999","mcq-482e5db0580ad7a0c6dcd21c","mcq-2c222ff05e233d6a6fe09f61","mcq-8a61d27740b818d564cb66db","mcq-b369cd97128201e3adc35ff2","mcq-785a4230600c05c8a0444ab0","mcq-7efe9820383252fed75a57f3","mcq-8b25bc06ab666f9e2b1a5628","mcq-8b36b598cac06e91899edce8","mcq-0faa79575e1a3909f7fe1a45","mcq-615da4372f3d7cd89c632fe0","mcq-d7c7ad0bb2f24dee0567b3f7","mcq-9a09fc2b9a67a17116383026","mcq-ec6a8c1e79c5bc694523e012","mcq-07260844643f477f7ea9f8b6","mcq-5eb4f45ce8b5cd0fcedf42b4","mcq-0cb5ebbfdf9b6fcfbc2a7d24","mcq-939ad01531aebac54aa5551e","mcq-84fa6dc3c314a805e10625d0","mcq-018eecf946f6c4723e623f87","mcq-3d120d60b44ebbce0e55c23d","mcq-dec5b2d9a1569388157fbb78","mcq-798e5135a26163ef6dffd071","mcq-30a2e6835201b355520bb643","mcq-959b2f7d4e884127feb5dee5","mcq-d79d36476fe3e232ef569c3b","mcq-795a696d9c7f471710b9b997","mcq-00b9b9822a9b7b24da0bd91d","mcq-7b449356dc0715968d32c786","mcq-58a04b283657962e9f907d32","mcq-5a7769df58e6752daab8f368","mcq-15ddfa8d760efc194c98842e","mcq-952ebd403345094b6fb69606","mcq-0ba172a800956db1ad8340e2","mcq-02c78be8cd00ab0dea389f6c","mcq-c03b21422191034ebf49396f","mcq-b1a4b7a2d538b16a7f2e9b81","mcq-9f42d74bd26f15ffdb55fe39","mcq-80eed129e94991d5ae264cf6","mcq-50bd99fe129b98545fb2a618","mcq-542fe25caa15084e7a906818","mcq-719f2a5a1968c48e7786228a","mcq-b89830e04e2015a654aedb5b","mcq-947bf4251bbb21fa3b518225","mcq-0ef5e6301b0ed69bac58a18d","mcq-dd3266a0bf3da1788c4b0063","mcq-96b733515a3824047182db49","mcq-3db8f79d6c1ea4dc3c778d48","mcq-8b637e17425ea3d9ccdc51d9","mcq-c97d4d9e4b8d84832ba06d5f","mcq-7f4e6fbffc0b9d2c1534e39f","mcq-7593edb2a1e3694c0322514e","mcq-966284c984d29dce05cbf04e","mcq-99a09e2d50e660d6aa264a73"],"2023-Jun-Basic":["mcq-d852902c476364b525be2fb0","mcq-a77459f28aa5bea68b87e0b9","mcq-ea5d2390c7896a41cfa7e3a6","mcq-187eadc07d0f6464af5a1c18","mcq-1c216c76c7ca78a420618afe","mcq-1075f6c0fed2b86a8c672639","mcq-45b29368078d5d087a1a0b91","mcq-0248cf414c0e282383f0c986","mcq-7faf3ea2990c59570295210c","mcq-c6a327d1e984cf14664a4c22","mcq-194c7693fedb20234ecb92da","mcq-ac1abd6998b64fa59be16762","mcq-2f6126281b7935fddb54098c","mcq-693f1143542d4d4e9cf87a06","mcq-9643bbe4c185d5b5e3955d8b","mcq-03e515ea1394f1b7d0176064","mcq-452a5972839367e2dbab3541","mcq-bd9893fe8c4027b4668a863e","mcq-f9a24fcda06002dc5dd9baca","mcq-a476927383fb7c173d729ef2","mcq-76624b03e2c62f9093ab0142","mcq-558754bdd0a7904a5c8cdd50","mcq-795f2687afa4d5918ddb65de","mcq-7df358e819f02b4a8d3dd0d7","mcq-6bdf0a9ecbc4429ad722fe0c","mcq-26e8f15baa3a145e21c8d533","mcq-5ca3f594502cdce2347b4070","mcq-7e29198920ca95a14795d359","mcq-b278a02fd7eb7f2e75f74912","mcq-e4acb3e9acd387f3ab55774a","mcq-368d1c6ff706583ac2c3f156","mcq-d62027de720f4bc81315d771","mcq-4dff765078655193f686e847","mcq-0b0784b75b4373eb612a632d","mcq-432e69e7294ba1333bbb87f6","mcq-7b5f1873a64c120ce3892039","mcq-0081f896ab2a7645732697e6","mcq-d4597da4db93e15793da0f6a","mcq-7bd5c333fb742a1192c41f33","mcq-09dd973c12abe37ee635c2e7","mcq-9133456e88257f8d41edd4d4","mcq-18c32735090147ca21409515","mcq-c6818d990da1a7ac4b1db4da","mcq-7edc67e3460bd7dcaca620c0","mcq-ae0d624a5184f046705b0afe","mcq-b80e76fc9d76538fb9789ac7","mcq-78b3359272a717f584c23b2c","mcq-04094d640ab7256b38fe0c81","mcq-e71329f82512960352dd33a0","mcq-04264ad2870fe33fb2ff62e0","mcq-7025f4162f1dd6a89f317d36","mcq-8a514bfc5ba51ab24031b86b","mcq-3bde7ff46a9992e97fc59c24","mcq-d174954cc165e4a4bf4cb9e3","mcq-526291ef04bcef123eab45db","mcq-2a6291bad9a3b4e07c81b32e","mcq-5bd556826b1d81bb1416aceb","mcq-6e959b7192d8e122edb0cdea","mcq-4de2f99d12c0f96618a8056a","mcq-ac3eccdcd0b272b7e74ac6e3","mcq-7f4a3ed0b5c9a81e1780006a","mcq-93174381fd654b82b0cca672","mcq-db33e5272b5446975d8f55e1","mcq-eea29e0984ea5088b834d159","mcq-8ba7d7954ed6189c4c1f69cc","mcq-c040b7a76725684cad927088","mcq-5687d58f50abb0a5affaee3d","mcq-e3682940da67f696841ee7d2","mcq-041747d2188be93271d452d3","mcq-8180581eed958ca16d78940c","mcq-2300745d4729a76c5c6eaf36","mcq-18741c7ea62219890efeda8a","mcq-44875ac01536e75940855557","mcq-d034cd9715f2f2dd845cca98","mcq-0a8fce186272773039f15df2","mcq-87d97d9a7a60602c31a10797","mcq-af7e2902ab0c68c1979a7e51","mcq-b68785058ba8da505dadd1b0","mcq-95f642a729895dc17239d748","mcq-13fabc9f0d6f8fd34d20852e","mcq-703cfc1d9afec925dcee40fd","mcq-e8ba38432f0a33923c977eb3","mcq-451247c9890caf3f339aeb4d","mcq-77439aa8a979ace4bbc4db8e","mcq-6a3a4989b7a53b19593f44a7","mcq-971cda5e21170c33b0d0b53a","mcq-b548e0a478043a7ca7d21e89","mcq-1464838102c98ff3a34184c7","mcq-f6c1d45922e1027bb5ab4324","mcq-4b44b39c5b0c8af6453401f9","mcq-892e75ca458f60b67b249129","mcq-6e0a38035542e644273558de","mcq-d916d6ad3dc4260447e9cfc6","mcq-a755639ae8845f1d1ee36a9e","mcq-b345342fb42d42167d25ca2b","mcq-cb7d90148e8999fdf9097145","mcq-76fb4ce0edbbab9f1ac529f2","mcq-6e143cb30a2a136307230c2d","mcq-d867a75a5001c634eaea9903","mcq-7269ecbc837c5195db734120","mcq-ff19c1f7f610de55dfb31dfc","mcq-fd87e9c1bd94354816599257","mcq-c2b13ae10a2de825c6655c6f","mcq-d158b3d453ec914cde1d144f","mcq-8af38ea7cc6ef7cd16c20dde","mcq-1fcd40e8291a57c865060963","mcq-d2c5ea7ebee8dc1b114cfb92","mcq-5b3d25d4b678f4cbcbc23c62","mcq-ad02c00722b5838e95603651","mcq-6109da3d3d42107aafeb13c6","mcq-25fade3bda9f47fba53505e6","mcq-4bed59ae3cf1737ee204e0c1","mcq-b87950cb6b2124547e0a8d7f","mcq-404df6b6e3e250f64badb08a","mcq-f487d5826d3f57bd7350d653","mcq-28b6d2af7cf87462379ebe90","mcq-80487577b314a49f9eb9ccb2","mcq-d12eab8258f56c4efbb24244","mcq-cbefe6f6ea86d7a584e4cf49","mcq-52e0e246a50af6e23d65cdc9","mcq-c4febd7011941016300c7113","mcq-16698237bb30901d28c0e493","mcq-fa33b286f3d03d33e2242529","mcq-356253b1a4c51ce96b4853a6","mcq-65910adada8721d69854960e","mcq-d4b7c6cbda3fa63a7b531e1f","mcq-5c4353506d173329433ddcfd","mcq-7559bbef5d36d19293f61fdb","mcq-ee73ea858c1d1c10cde961d1","mcq-3e4e1b390481aacf895fd038","mcq-348c8c04d2fba9a6387eecb4","mcq-061a9c2d5ed0ac98d4dcc4e2","mcq-05574ff483fe1ec5a11fada4","mcq-2e8b0536cb4bfe34d45e5e24","mcq-a81ff753d6439a0b7f790cde","mcq-dda6ac411f9ab187b0ed6d34","mcq-9f0c84ea3ff158eef97c2d8b","mcq-e247c689f7a545bc6908eec6","mcq-8089be13ac1cd692bafd6352","mcq-5e98e5b4f20aeaa91b485dcd","mcq-79bfe3e8ec7ff4a5fc6fbe82","mcq-1d41070f456b3c0fbf7f70a1","mcq-6cdbfa9491aed8865e110cf1","mcq-869dc3c1df55e49dcae5adad","mcq-7552a6dd542e23f1abd1283c","mcq-eb71eace5252ecf44288451b","mcq-2f1d2b2cbe993080e401288d","mcq-2a44e79a3f2ef60a79e535cf","mcq-edb56cc276c9ff8b92f5efb3","mcq-0662767261beedf403801302"],"2022-Jun-Basic":{"ids":["mcq-84d3d5742962924755e8f0b3","mcq-f547478edb34790220a0c2ec","mcq-7e475d72d1c6b9b8c726614b","mcq-7b6cc300fca7b2feb736490d","mcq-34851c7f12c60ea021445215","mcq-367e30a2ed9b80657da3ed48","mcq-ad6d7a87fc32ca548731a09f","mcq-e67fa2aa6374604736fbf3dd","mcq-d7379922f12176eafcb6759f","mcq-541d754d4b0be259fbc19247","mcq-0bc3f87851eec6c1dbe14f6a","mcq-709d9ab5d0c401eb1452d6ac","mcq-afc82d0e912ff00e3c80ab3e","mcq-bec9f7bc700b6732cb9a08cd","mcq-a41da8d2368fbd84594bf843","mcq-fda71abd73e488940f33d8a8","mcq-fb38ffdddc5df94e127de7f1","mcq-f1b068fb860ad775dde65af8","mcq-4b2eecbd346cf984c3b9e3ed","mcq-9ede49a4be37835024268ced","mcq-13327a29535d18ffb684c32a","mcq-c0cc138e1a6ccfd5eaa9fa9d","mcq-04ea2ac93db30b1025979f93","mcq-34ff8f5428c6552af1c3341b","mcq-c2f3239eca775e444df39c25","mcq-4aa2c99dfcccf398fd3aa8c9","mcq-d197b64bdd5cccc4cb77d9b4","mcq-56a18f5157de81e337b3769d","mcq-96c14291d2e808ba8a7b3d45","mcq-c5345b7ff1fe72dfb2afcbb8","mcq-da1e76694d63f5b833729f75","mcq-f3014e4124339403b1e47209","mcq-93ed9b58f5e9451decd9ae85","mcq-f36a867b1cc82a728769c382","mcq-c24f583e2f83fe771a93990b","mcq-910c7b9e34f0328d4580d477","mcq-55806966640834d88ff96fbd","mcq-e2a9158c86980c885a07c5d2","mcq-dcd1c4f9584716e2e478c212","mcq-72e3ae0b41e7da23ee8ad9df","mcq-77b00818873a0ab6f67a6a08","mcq-663fcbfa80f7875e874f04c2","mcq-337fb16dd9a502a6454e5030","mcq-b46cd8ffb128f21dac24b95e","mcq-229f23d07885f884509c55bc","mcq-22ad374d60860dc3b36fced5","mcq-5b7cd8474f47b3387f03b012","mcq-f61f4503b91e103bbd6d96d0","mcq-cae00a287bb5d67f443b04bb","mcq-4d0d80bd3f778a9252f39413","mcq-b50ef7b89d34aea2228e11f4","mcq-efa1a6064be7ba2a539f8ad4","mcq-48b3e914fdc09c76a0914ec8","mcq-798fb694dcfce37c2510c4c9","mcq-ad8f9b04acffdb6278c04c33","mcq-58097bd742d304c155cd4494","mcq-d764e07a9fdb51c47a768144","mcq-f5025ceee46f239e675bf3b4","mcq-b64b2a93425c5569d9a155e6","mcq-e3c3ec0e57070e39c010d2fe","mcq-45749d681803996f9d8c2392","mcq-f121837cfb50e262575eef98","mcq-6f21fad051c4bdf45e220b18","mcq-644ec3dbed6cc9d59591d245","mcq-7d142f5429d687f80e6f9eef","mcq-df621afa3901e0520fadaaf0","mcq-8c6249eede6e862a64792745","mcq-e3641c7ad953ca3a3d403746","mcq-3cb8fac0718a2905aacae94c","mcq-7fdc07afc2be6fd590641b66","mcq-f365a90a91b0e154885b1034","mcq-186034b9ada01a15d0310a5d","mcq-a7798f290b31f35764fbf6d8","mcq-b12477251a8488577c30c601","mcq-6ae30a391bf09c01f274cc21","mcq-d0c122ff80001a3a8a9c3490","mcq-e912594a9fb26110b2414061","mcq-77c63ac1cd72982a0e62f19f","mcq-5e8b2616064c7017b1a9e357","mcq-e21515dd83a262fc0568e173","mcq-5148c45e20a14edc6b3c205b","mcq-5b0c5d8693a2a6b69ff477c9","mcq-76c3fe4d0034388d48825975","mcq-75f20a243f65f847ffef005f","mcq-5bf331fde8ae2c6f9f86f24b","mcq-06ed2999f88c1ab0c78b66e4","mcq-6c76daed1c0fae0916954643","mcq-241d17b10ca8797e300714dc","mcq-3ed537d091c4ac13b638e895","mcq-ac5dbf93b93126b7b23d4967","mcq-c659381a9b8442881efcb5a1","mcq-fd9d0f637d71d1ae1ad4cae6","mcq-c6b00b5d138b700320dd560b","mcq-39daaaaa01ff78a8a4d73bcf","mcq-2248e492e6c2e7ba57331629","mcq-ddef9cf1f78256b78075c984","mcq-98b49863a810b2eb913c19a8","mcq-fb612354b8ab97a21a687655","mcq-54dfe84830860d7279d79548","mcq-b53c26359f2994f24955cccd","mcq-dd7ed65ce061caa70a48b6d8","mcq-710ddcd816a70973a65005c0","mcq-628243869b61e797288d9b73","mcq-e18382ed19c0f2fa67ea791d","mcq-c481ae0c879aa89cfc6a7097","mcq-aa5e3ea32669e116822f830b","mcq-beb097c831ad72e5aa36d24b","mcq-0a415167188590e1dbe27db6","mcq-385de4387a7124400a6ad214","mcq-6a950d5f4736fd28245f3178","mcq-072729c764414d1d0f52d12b","mcq-24bf6927af24d24c65599ed0","mcq-c5381e8148eef525ce5f1ed3","mcq-1dc986e49fd4e512f9a3ad6b","mcq-04af6922b6ce15ee08b5dde4","mcq-3fc00342c2b33b3faf8524fe","mcq-6e91c4e856e00e206896813b","mcq-9a99d84c53c51ab5655c9e9f","mcq-d6c56dd7544c3a3d32fba186","mcq-de3ff0b489d44ce2c80f99b8","mcq-5b24a87b943acb8c2ca491fa","mcq-8ce9b449585f12091a83a5a0","mcq-ef148976c34a2adcb6f4d8f2","mcq-bcbe84b9e53edf0334e59617","mcq-ef3426028fa6cb667671712a","mcq-3e675e33dfe397f0c65ed6b2","mcq-e74489c7121ffb6d28b68f86","mcq-b0d463488e7bc02505400fdc","mcq-87e574345e234de9dc82baf0","mcq-acdd092d3ca3895068d78bf9","mcq-01c8254e450aebaf3421ecef","mcq-82b747b1e7209a6b1d69c396","mcq-57a3bb2bb945291877cd1880","mcq-e57a9d50d6eb5bd72f698eb9","mcq-45363f4df133dffa8246bc80","mcq-b578cae21497c87587477f29","mcq-fbf319bb022a4ec65f65f7d7","mcq-898666baf9496c7d8416520f","mcq-d6748657de083968f8b92b3a","mcq-2c7d999fca2f3dbc8f8a510d","mcq-76f3b29a2645cc4b4f17fd4d","mcq-bbdf22cee53921218b095602","mcq-e0e8147be35a07d3aeafd2db","mcq-fdc8c662ef0d9ba8cca8ec07","mcq-d7ff82fae1e71a1c17a2a0fe","mcq-d1c3b66dd4f9220043887b20","mcq-ec9219ca017b0042d2b52e06","mcq-157ca6a44bb9b9d829e0e656","mcq-ce1f4898cb83cd323c5be97e","mcq-d4c5ed16d4adcbcec8e93954"],"acceptedOverrides":{"mcq-9ede49a4be37835024268ced":[1,2],"mcq-c2f3239eca775e444df39c25":[2,3],"mcq-f3014e4124339403b1e47209":[0,3],"mcq-dcd1c4f9584716e2e478c212":[0,1,2],"mcq-337fb16dd9a502a6454e5030":[0,1,2,3],"mcq-ad8f9b04acffdb6278c04c33":[0,1,2,3],"mcq-7d142f5429d687f80e6f9eef":[0,3],"mcq-186034b9ada01a15d0310a5d":[0,1,2,3],"mcq-2248e492e6c2e7ba57331629":[0,1]}}};
  // END GENERATED BASIC SITTINGS
  const basicIds=s=>{const entry=Object.hasOwn(BASIC_SITTINGS,s)?BASIC_SITTINGS[s]:null;return Array.isArray(entry)?entry:entry?.ids||null;};
  // Appeal keys affect this sitting's result only; normal logs and review use q.accepted.
  const scoreAccepted=(q,sitting)=>BASIC_SITTINGS[sitting]?.acceptedOverrides?.[q.id]||q.accepted;
  const appealNote=(q,sitting)=>{const extra=scoreAccepted(q,sitting).filter(i=>!q.accepted.includes(i));return extra.length?'Basic-track appeal: also accepted '+extra.map(i=>'ABCDE'[i]).join(', '):'';};
  const sittingSize=s=>basicIds(s)?.length||100;
  const sittingOK=s=>/^(2020|2021-Dec|2022-Jun|2023-Jun|2024-May|2024-Sep|2025-Jun|2026-Jun)-Subspec$/.test(s)||!!basicIds(s);
  const runOK=id=>typeof id==='string'&&/^[\w-]{1,80}$/.test(id);
  const empty=()=>({version:1,at:0,session:null,history:{}});
  const scored=(q,sitting=q.t)=>(!!basicIds(sitting)||q.mockEligible!==false)&&!q.o.every((_,i)=>scoreAccepted(q,sitting).includes(i));
  // Validation also runs before the bank loads; retain pre-v293 totals of 150.
  const basicUnscored={'2026-Jun-Basic':2,'2025-Jun-Basic':8,'2024-Sep-Basic':3,'2024-May-Basic':4,'2023-Jun-Basic':3,'2022-Jun-Basic':6};
  const label=s=>s.replace(/-(Subspec|Basic)$/,'').replace('-', ' ')+' · '+(basicIds(s)?'Basic track':'Subspecialty');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const elapsed=ms=>{const n=Math.ceil(ms/1000);return Math.floor(n/3600)+':'+String(Math.floor(n/60)%60).padStart(2,'0')+':'+String(n%60).padStart(2,'0');};
  const date=at=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(at).replaceAll('/','.');
  function validResult(r){return record(r)&&sittingOK(r.sitting)&&stamp(r.at)&&Number.isInteger(r.correct)&&Number.isInteger(r.total)&&r.total>0&&(basicIds(r.sitting)?(r.total===sittingSize(r.sitting)||r.total===sittingSize(r.sitting)-basicUnscored[r.sitting]):r.total<=100)&&r.correct>=0&&r.correct<=r.total&&stamp(r.timeMs)&&typeof r.automatic==='boolean'&&
    (r.answered===undefined||Number.isInteger(r.answered)&&r.answered>=r.correct&&r.answered<=sittingSize(r.sitting));}
  function valid(v){
    if(!record(v)||v.version!==1||!stamp(v.at)||!record(v.history)||!Object.entries(v.history).every(([id,r])=>runOK(id)&&validResult(r)))return false;
    const s=v.session;if(s===null)return true;
    const size=sittingSize(s?.sitting),expected=basicIds(s?.sitting);
    if(!record(s)||!runOK(s.id)||!sittingOK(s.sitting)||!['running','submitting','submitted'].includes(s.status)||!stamp(s.at)||!stamp(s.startedAt)||!stamp(s.deadline)||s.deadline<=s.startedAt||s.deadline-s.startedAt>86400000||!Number.isInteger(s.position)||s.position<0||s.position>=size||!Array.isArray(s.ids)||s.ids.length!==size||new Set(s.ids).size!==size||!s.ids.every(idOK)||expected&&s.ids.some((id,i)=>id!==expected[i])||!record(s.answers)||!Object.entries(s.answers).every(([id,n])=>s.ids.includes(id)&&Number.isInteger(n)&&n>=0&&n<=4)||!Array.isArray(s.flags)||new Set(s.flags).size!==s.flags.length||!s.flags.every(id=>s.ids.includes(id)))return false;
    if(s.status==='running')return s.commit===null;
    return validResult(v.history[s.id])&&record(s.commit)&&HazzardMCQ.validStore({version:1,answers:s.commit.answers})&&Object.keys(s.commit.answers).length===size&&Object.keys(s.commit.answers).every(id=>s.ids.includes(id))&&HazzardReview.valid(s.commit.review);
  }
  function read(){const v=HazzardStorage.readProtected(KEY,empty);if(!valid(v))throw Error('Saved exam simulation is unreadable. Existing data has been kept.');return v;}
  const orderedResults=history=>Object.entries(history).sort((a,b)=>b[1].at-a[1].at);
  // Older history keeps the score alone. A zero score does not prove that
  // the paper was blank unless its original answers are still available.
  const blankSubmission=session=>session&&Object.keys(session.answers).length===0;
  const resultLabel=(r,session)=>r.answered===0||blankSubmission(session)?'Submitted blank · 0 answered':'Score '+r.correct+' of '+r.total;
  function merge(a,b){
    if(!a)return b;if(!b)return a;
    const history={...b.history};
    for(const [id,r] of Object.entries(a.history||{})){
      const prior=history[id];
      if(!prior||r.at>prior.at||r.at===prior.at&&(r.answered!==undefined||prior.answered===undefined))history[id]=r;
    }
    let session=(a.at>=b.at?a:b).session;
    if(a.session&&b.session&&a.session.id===b.session.id){
      const rank={running:0,submitting:1,submitted:2};
      const newer=rank[a.session.status]===rank[b.session.status]?(a.session.at>=b.session.at?a.session:b.session):rank[a.session.status]>rank[b.session.status]?a.session:b.session;
      const older=newer===a.session?b.session:a.session;
      if(newer.status==='running'&&older.status==='running'){
        const idSet=new Set(newer.ids);
        session={...newer,answers:{...older.answers,...newer.answers},flags:[...new Set([...older.flags,...newer.flags])].filter(id=>idSet.has(id))};
      }else session=newer;
    }
    return {version:1,at:Math.max(a.at,b.at),session,history};
  }
  function write(v){if(!valid(v))throw Error('Past exams could not be saved.');HazzardStorage.setItem(KEY,JSON.stringify(v));dispatchEvent(new Event('hazzard-simulation-change'));return v;}
  let bankPromise,checking=false,backgroundError='';
  function bank(){return bankPromise ||= HazzardStudyHome.catalog().then(rows=>rows.filter(q=>q.kind==='past')).catch(e=>{bankPromise=null;throw e;});}
  const sittingLoads=new Map(),readySittings=new Set();
  function loadSitting(sitting,all){
    if(!sittingLoads.has(sitting)){
      const load=async()=>{
        const ids=basicIds(sitting);
        const wanted=ids?questions({sitting,ids},all):all.filter(q=>q.t===sitting);
        if(window.HazzardHomeSummary){
          const group=sitting.slice(0,sitting.lastIndexOf('-'));
          let response;
          try{response=await fetch('data/mcq/sittings/'+encodeURIComponent(group)+'.json');}catch(error){throw Object.assign(Error('Not saved offline yet. Reconnect and try again.',{cause:error}),{network:true});}
          if(!response.ok)throw Object.assign(Error('Sitting unavailable. Reconnect and try again.'),{network:true});
          let list;try{list=await response.json();}catch(error){throw Error('This sitting could not be read. Reload the reader and try again.',{cause:error});}
          const rows=new Map(list.map(q=>[q.id,q]));
          for(const q of wanted){if(!rows.has(q.id))throw Error('Incomplete paper. Your attempt is saved.');Object.assign(q,rows.get(q.id));}
        }else await HazzardQuestionData.hydrate(wanted);
        readySittings.add(sitting);
      };
      sittingLoads.set(sitting,load().catch(e=>{sittingLoads.delete(sitting);throw e;}));
    }
    return sittingLoads.get(sitting);
  }
  function questions(s,all){const byId=new Map(all.map(q=>[q.id,q])),expected=basicIds(s.sitting);const list=s.ids.map(id=>byId.get(HazzardMCQ.currentId(id)));if(expected&&s.ids.length!==expected.length||list.some((q,i)=>!q||q.examNumber!==i+1||(expected?expected[i]!==s.ids[i]||q.kind!=='past':q.t!==s.sitting)))throw Error('This sitting is incomplete. The saved attempt has been kept.');return list;}
  function finish(v){
    const s=v.session;if(s?.status!=='submitting')return v;
    // The journal is durable before either legacy store changes. Timestamp merges
    // make replay safe after a failed write, reload, restore or another tab.
    const blocked=new Set(HazzardStorage.blockedKeys());
    if(blocked.has(HazzardMCQ.KEY)||blocked.has(HazzardMCQ.LOG_KEY)||blocked.has(HazzardReview.KEY))throw Error('Saved answers, weekly log or review history could not be read. Your completed simulation is safe and will finish saving once storage is restored.');
    // Old journals contain 100 or 150 slots, including unchecked placeholders.
    // Only the choices actually made belong in the shared bank and review log.
    const attempted=new Set(Object.keys(s.answers).map(HazzardMCQ.currentId));
    const normal=HazzardMCQ.readStore(false),existing=HazzardMCQ.currentAnswers(normal.answers),answers={};
    for(const [id,a] of Object.entries(s.commit.answers)){
      const canonical=HazzardMCQ.currentId(id),prior=existing[canonical];
      if(attempted.has(canonical)&&a.checked&&!prior?.checked&&prior?.selected==null)answers[id]=a;
    }
    if(Object.keys(answers).length){
      const incoming=HazzardMCQ.migrateValue(HazzardMCQ.KEY,{version:1,answers});
      HazzardStorage.setItem(HazzardMCQ.KEY,JSON.stringify(HazzardMCQ.mergeStore(normal,incoming)));
    }
    for(const action of s.commit.logs||[])if(attempted.has(HazzardMCQ.currentId(action.id)))HazzardMCQ.appendLog(action);
    const reviewItems=Object.fromEntries(Object.entries(s.commit.review.items).filter(([id])=>attempted.has(HazzardMCQ.currentId(id))));
    if(Object.keys(reviewItems).length)HazzardReview.write(HazzardReview.merge(HazzardReview.read(),{...s.commit.review,items:reviewItems}));
    s.status='submitted';s.at=Math.max(Date.now(),s.at+1);v.at=s.at;return write(v);
  }
  async function submit(automatic=false){
    let v=read(),s=v.session;if(!s||s.status!=='running')return finish(v);
    const attempt=s.id,all=await bank();await loadSitting(s.sitting,all);
    v=read();s=v.session;
    if(!s||s.id!==attempt)return v;
    if(s.status!=='running')return finish(v);
    const list=questions(s,all),now=Date.now(),ended=Math.min(now,s.deadline),normal=HazzardMCQ.readStore(),review=HazzardReview.read(),answerUpdates={};
    // Store only changed review records; preserve the user's daily batch/settings.
    const reviewUpdates={...review,items:{}};const logs=[];
    let correct=0,total=0;
    list.forEach((q,i)=>{
      const id=s.ids[i],selected=s.answers[id]??null,at=Math.max(ended,(normal.answers[q.id]?.at||0)+1,(review.items[q.id]?.at||0)+1);
      answerUpdates[id]={selected,checked:selected!==null,at};
      if(selected!==null){const action=HazzardMCQ.logAction(q,'answer',s.id+':'+HazzardMCQ.currentId(id),ended);if(action){action.entry[1]=review.items[q.id]?.unsure?'u':q.accepted.includes(selected)?'c':'w';logs.push(action);}}
      if(!scored(q,s.sitting))return;
      total++;const right=selected!==null&&q.accepted.includes(selected);if(selected!==null&&scoreAccepted(q,s.sitting).includes(selected))correct++;
      const previous=HazzardReview.withGradeTime(review.items[q.id],normal.answers[q.id]);
      if(selected!==null&&(!right||previous))reviewUpdates.items[q.id]=HazzardReview.result(previous,{correct:right,unsure:previous?.unsure||false},at);
    });
    const result={sitting:s.sitting,at:ended,correct,total,answered:Object.keys(s.answers).length,timeMs:Math.max(0,ended-s.startedAt),automatic:automatic||now>=s.deadline};
    s.status='submitting';s.commit={answers:answerUpdates,review:reviewUpdates,logs};s.at=Math.max(now,s.at+1);v.at=s.at;v.history[s.id]=result;
    write(v);return finish(v);
  }
  let checkTimer=0;
  function syncClock(){
    let active=false;
    try{const st=read().session?.status;active=st==='running'||st==='submitting';}catch{}
    if(active&&!checkTimer)checkTimer=setInterval(check,1000);
    else if(!active&&checkTimer){clearInterval(checkTimer);checkTimer=0;}
  }
  async function check(){
    if(checking)return;checking=true;
    try{const s=read().session;if(s?.status==='submitting'||s?.status==='running'&&!s.pausedAt&&Date.now()>=s.deadline)await submit(true);backgroundError='';}
    catch(e){const text=HazzardHealth.plain(e,'The exam could not be submitted yet. It will retry; keep this page open.');if(text!==backgroundError)HazzardHealth.error('simulation submit',e);backgroundError=text;dispatchEvent(new Event('hazzard-simulation-error'));}
    finally{checking=false;syncClock();}
  }
  function startClock(){check();syncClock();addEventListener('hazzard-simulation-change',syncClock);addEventListener('pageshow',()=>{check();syncClock();});document.addEventListener('visibilitychange',()=>{if(!document.hidden){check();syncClock();}});addEventListener('storage',e=>{if(e.key===KEY||e.key===null){check();syncClock();}});}
  function mount({viewport,readerScroll,onShow,onHeader,openImage}){
    let displayedCrossouts={};
    const lifetime=new AbortController();
    const listen=(el,type,handler,options={})=>el.addEventListener(type,handler,{...options,signal:lifetime.signal});

    const host=document.createElement('section');host.id='mcqViewport';host.hidden=true;host.setAttribute('aria-label','Past exams');viewport.append(host);
    const notes=HazzardMCQ.questionNotes(host,listen);
     let all=[],loaded=false,busy=false,error='',setup=!history.state?.hazzardSimulationSearch,reviewing=!!history.state?.hazzardSimulationSearch,gridOpen=false,gridFilter='all',confirmSubmit=false,exitAttempt=null,selectedSitting=history.state?.hazzardSittingSetup||'',duration='240',custom='240',examRefs=null,loadingRefs=false,tocChapters=[];
    const place=HazzardMCQ.readPracticePlace();let restoringPlace=true;
    let linkedResult=new URLSearchParams(location.search).get('result');
    let resultPlace=history.state?.hazzardExamResults||null;
    function enterReview(position){
      rememberResults();
      HazzardRouter.commitUI(location.href,{...history.state,hazzardExamResults:resultPlace,hazzardExamReview:null},true);
      HazzardRouter.commitUI(location.href,{...history.state,hazzardExamReview:resultPlace.session},false);
      reviewing=true;gridOpen=false;gridFilter='all';
      edit(s=>{s.position=position;},true);
    }
     listen(window,'popstate',()=>{
       const state=history.state,s=read().session;
       if(loaded&&controller.active&&setup&&selectedSitting!==(state?.hazzardSittingSetup||'')){
         selectedSitting=state?.hazzardSittingSetup||'';
         render();
       }
      if(!loaded||!controller.active||!s||s.status!=='submitted'||state?.hazzardExamResults?.session!==s.id)return;
      resultPlace=state.hazzardExamResults;
      reviewing=state.hazzardExamReview===s.id;
      gridOpen=false;gridFilter='all';
      render();
      if(reviewing)host.scrollTop=0;else restoreResults();
    });
    function rememberResults(){
      resultPlace={session:read().session?.id,entry:history.state?.hazzardTrail,scroll:host.scrollTop,showAll:!!host.querySelector('.sim-all-chapters[open]'),chapters:[...host.querySelectorAll('.sim-result-chapter[open]')].map(group=>group.dataset.chapter)};
    }
    function restoreResults(){
      if(!resultPlace||resultPlace.session!==read().session?.id)return;
      const allChapters=host.querySelector('.sim-all-chapters');
      if(allChapters)allChapters.open=!!resultPlace.showAll;
      for(const group of host.querySelectorAll('.sim-result-chapter'))group.open=resultPlace.chapters.includes(group.dataset.chapter);
      host.scrollTop=resultPlace.scroll;
    }
    function remember(){if(!loaded||!controller.active||viewport.hidden||restoringPlace)return;const session=read().session;if(linkedResult&&session?.id!==linkedResult)return;HazzardMCQ.rememberPractice('simulation',{id:session?.ids[session.position]||null,scroll:host.scrollTop,sessionId:session?.id||null,setup,reviewing,gridOpen});}
    listen(host,'scroll',remember,{passive:true});
    listen(host,'click',e=>{if(e.target.closest('a[href]'))remember();else if(!e.target.closest('[data-cross]'))queueMicrotask(remember);});
    listen(window,'pagehide',()=>{notes.flush();remember();});listen(document,'visibilitychange',()=>{if(document.hidden){notes.flush();remember();}});
    const controller={active:false,dispose(){notes.flush();this.active=false;lifetime.abort();search.dispose();clearInterval(clock);host.remove();},flushErrorRule:notes.flush,search(){notes.flush();search.open();},get hasUnsaved(){try{return read().session?.status==='submitting';}catch{return true;}},save(){check();},remember,sync(){if(loaded)render();},show(){controller.active=true;host.hidden=false;readerScroll.style.visibility='hidden';readerScroll.inert=true;onShow();if(!loaded)return load();else render();}};
    function ensureRefs(){
      if(examRefs||loadingRefs||!window.HazzardEvidence?.references)return;
      loadingRefs=true;
      const tocReq=window.HazzardHomeSummary&&window.HazzardStudyHome?.reviewContext?HazzardStudyHome.reviewContext().then(ctx=>ctx?.toc?.chapters||[]).catch(()=>[]):fetch('data/mcq/hazzard8e-toc.json').then(r=>r.ok?r.json():{chapters:[]}).then(t=>t.chapters||[]).catch(()=>[]);
      Promise.all([HazzardEvidence.references(),tocReq]).then(([data,chapters])=>{examRefs=data;tocChapters=chapters;if(loaded&&!lifetime.signal.aborted&&read().session?.status==='submitted'){const y=host.scrollTop;render();host.scrollTop=y;}}).catch(()=>{}).finally(()=>{loadingRefs=false;});
    }
    function nextFlaggedIndex(s){
      if(!s?.flags?.length)return -1;
      const n=s.ids.length;
      for(let offset=1;offset<=n;offset++){const idx=(s.position+offset)%n;if(s.flags.includes(s.ids[idx]))return idx;}
      return -1;
    }
    function scrollGridToCurrent(){
      requestAnimationFrame(()=>{
        const current=host.querySelector('.sim-grid [aria-current="step"], .sim-grid [aria-current="true"]');
        if(!current)return;
        const grid=current.parentElement,tile=current.getBoundingClientRect(),bounds=grid.getBoundingClientRect();
        if(tile.top<bounds.top||tile.bottom>bounds.bottom)grid.scrollTop+=tile.top-bounds.top;
      });
    }
    function closeGrid(){
      const y=host.scrollTop;
      gridOpen=false;
      render();
      host.scrollTop=y;
      host.querySelector('[data-sim="grid"]')?.focus();
    }
    function reviewTargetFor(q){
      const refEntry=examRefs?.questions?.[HazzardMCQ.currentId(q.id)]||examRefs?.questions?.[q.id];
      const resolved=window.HazzardEvidence?.resolveReferenceTarget?.(q,refEntry,tocChapters,null);
      if(resolved?.readHref){
        return {href:resolved.readHref,refLinkHref:resolved.refLinkHref||'',label:resolved.readLabel,page:resolved.readPage,chapter:resolved.readChapter,extraReadLinks:resolved.extraReadLinks||[],refEntry};
      }
      return {href:null,refLinkHref:'',label:'',extraReadLinks:[],refEntry};
    }
    function linkifyReviewReferences(q){
      const exp=host.querySelector('.mcq-explanation');
      if(!exp)return;
      const target=reviewTargetFor(q);
      if(target.refLinkHref){
        for(const p of exp.querySelectorAll('p')){
          const text=p.textContent.trim();
          if(!/^(?:Reference|\u05d0\u05e1\u05de\u05db\u05ea\u05d0) \u00b7 /u.test(text)||p.querySelector('a[href]'))continue;
          p.classList.add('mcq-ref-bar');
          if(window.HazzardEvidence?.linkifyReferenceParagraph){
            HazzardEvidence.linkifyReferenceParagraph(p,target.refLinkHref);
          }else{
            const a=document.createElement('a');
            a.href=target.refLinkHref;a.className='mcq-ref-link';a.dataset.standaloneLink='1';
            const span=document.createElement('span');span.className='mcq-ref-link-text';span.textContent=text;
            a.append(span);p.replaceChildren(a);
          }
        }
      }
      const sourceEl=host.querySelector('.mcq-source');
      if(sourceEl&&target.href){
        if(!exp.querySelector('.mcq-ref-bar')&&target.refLinkHref&&target.refEntry?.pages?.some(p=>p.page===target.page&&p.available&&!p.citationOnly)){
          HazzardEvidence.linkifyReferenceParagraph(sourceEl,target.refLinkHref);
        }
        const wrap=document.createElement('span');wrap.className='mcq-ref-links';wrap.dataset.readerMetadata='ref-links';wrap.dir=exp.dir;
        const linked=new Set([...sourceEl.querySelectorAll('a[href]'),...exp.querySelectorAll('.mcq-ref-bar a[href]')].map(a=>a.href));
        for(const dest of [target,...(target.extraReadLinks||[])]){
          const url=new URL(dest.href,location.href).href;
          if(linked.has(url))continue;
          linked.add(url);
          const link=document.createElement('a');link.href=dest.href;link.className='mcq-page-link';link.dataset.standaloneLink='1';
          link.textContent=HazzardMCQ.sourceLinkLabel(dest.label,exp.lang==='he');wrap.append(' · ',link);
        }
        if(wrap.childElementCount)sourceEl.append(wrap);
      }
      const qEl=host.querySelector('.mcq-question');
      if(qEl){
        if(window.HazzardLawCards?.questionLinks)HazzardLawCards.questionLinks(qEl,q.id,q,false);
        else window.HazzardLoadScript?.('js/law-cards.js').then(()=>{if(qEl.isConnected)window.HazzardLawCards?.questionLinks?.(qEl,q.id,q,false);}).catch(()=>{});
      }
    }
    async function load(){
      host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page">Loading exam simulation…</div>';
      try{
        await HazzardMCQ.loadAliases();all=await bank();loaded=true;await check();
        const v=read();
        if(!linkedResult||!Object.hasOwn(v.history,linkedResult))linkedResult=null;
         const resume=place?.screen==='simulation'&&place.sessionId===(v.session?.id||null);
         if(linkedResult){setup=false;reviewing=false;}
         else if(v.session?.status==='running'&&!v.session.pausedAt){setup=false;reviewing=false;gridOpen=false;}
         else if(resume&&new URL(location.href).searchParams.has('practiceResume')){setup=!!place.setup;reviewing=!!place.reviewing;gridOpen=!!place.gridOpen;}
        if(resultPlace&&resultPlace.session===v.session?.id){reviewing=history.state?.hazzardExamReview===resultPlace.session;setup=false;}
        render();search.restore();
        await Promise.all([...host.querySelectorAll('img')].map(img=>img.decode().catch(()=>{})));
        requestAnimationFrame(()=>{if(resume&&!linkedResult)host.scrollTop=place.scroll;restoringPlace=false;remember();});
      }catch(e){error=HazzardHealth.plain(e,'The exam simulation could not be opened. Reload the reader and try again.');host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><p role="alert">'+esc(error)+'</p><button data-sim="load">Try again</button></div>';}
    }
    const search=HazzardQuestionSearch.mount({host,allowAll:false,
      getItems:async(_all,chapterQuery)=>{const s=read().session;if(!loaded||!s)throw Error('Start or resume a simulation to search its paper.');const byId=new Map(all.map(q=>[q.id,q])),members=chapterQuery?await HazzardPracticeDirectory.chapterIds(chapterQuery):null;return s.ids.map(id=>byId.get(id)).filter(q=>q&&(!members||String(q.chapter)===chapterQuery||members.has(q.id))).map(q=>({id:q.id,kind:'past',t:s.sitting,examNumber:q.examNumber,stem:q.q,text:[label(s.sitting),'Q'+q.examNumber,s.sitting,q.q,...q.o].join(' ')}));},
      openQuestion:(id,leave)=>{const s=read().session,index=s?.ids.indexOf(id);if(index===undefined||index<0)return;edit(v=>{v.position=index;},true);setup=false;reviewing=s.status==='submitted';gridOpen=false;leave();history.replaceState({...history.state,hazzardSimulationSearch:s.status==='submitted'},'');render();host.scrollTop=0;}
    });
    function sittings(){
      const answered=new Set(),add=id=>answered.add(HazzardMCQ.currentId(id));
      for(const answers of [HazzardMCQ.readStore().answers,HazzardMCQ.readPaper()?.paper?.answers||{}]){
        for(const [id,a] of Object.entries(answers))if(a.checked)add(id);
      }
      const log=HazzardMCQ.rawValue(HazzardMCQ.LOG_KEY,HazzardMCQ.validLog,HazzardMCQ.emptyLog);
      for(const [id,events] of Object.entries(log.items))if(events.some(e=>e[4]==='answer'&&!e[5]))add(id);
      return [...new Set(all.filter(q=>q.kind==='past'&&sittingOK(q.t)).map(q=>q.t))].map(sitting=>{const ids=basicIds(sitting);return {sitting,count:all.filter(q=>(ids?ids.includes(q.id):q.t===sitting)&&answered.has(q.id)).length};}).sort((a,b)=>a.count-b.count||b.sitting.localeCompare(a.sitting));}
    function historyHTML(v){const entries=orderedResults(v.history);return entries.length?'<details class="sim-history"><summary>Result history ('+entries.length+')</summary><ul>'+entries.map(([id,r])=>'<li><strong>'+esc(label(r.sitting))+'</strong><br>'+esc(date(r.at))+' · '+resultLabel(r,v.session?.id===id?v.session:null)+' · '+elapsed(r.timeMs)+'</li>').join('')+'</ul></details>':'';}
    function setupHTML(v){
      if(selectedSitting){
        return '<form class="exam-start-card" data-sim-start><h2>'+esc(label(selectedSitting))+'</h2>'+
          '<p>'+sittingSize(selectedSitting)+' questions</p><label>Time limit (minutes) <input name="duration" type="number" min="1" max="1440" required value="'+duration+'"></label>'+
           '<div class="practice-result-actions"><button class="primary" type="submit" name="sitting" value="'+selectedSitting+'">Start exam</button></div></form>';
      }
      const latest=new Map();
      for(const [id,record] of orderedResults(v.history))if(!latest.has(record.sitting))latest.set(record.sitting,{...record,status:resultLabel(record,v.session?.id===id?v.session:null)});
      const rows=sittings().sort((a,b)=>b.sitting.localeCompare(a.sitting)).map(({sitting})=>{
        const active=v.session?.sitting===sitting,score=latest.get(sitting);
         const state=active&&v.session.status!=='submitted'?'In progress':score?.status;
        const name=esc(label(sitting));
        const button=active?'type="button" data-sim="resume"':score?'type="button" data-past-score="'+sitting+'"':'type="button" data-exam-sitting="'+sitting+'"';
         return '<button class="sitting-row" '+button+' '+(!active&&!score&&v.session&&v.session.status!=='submitted'?'disabled':'')+'>'+HazzardIcon('calendar')+'<strong>'+name+'</strong>'+(state?'<small>'+state+'</small>':'')+'</button>'+
           (score&&!active?'<div data-score-for="'+sitting+'" hidden><p>'+esc(date(score.at))+'</p><button type="button" data-exam-sitting="'+sitting+'" '+(v.session&&v.session.status!=='submitted'?'disabled':'')+'>Sit again</button></div>':'');
      }).join('');
      return '<section aria-label="Exam sittings">'+rows+'</section>';
    }
    function appealHTML(s){const byId=new Map(all.map(q=>[q.id,q]));return Object.keys(BASIC_SITTINGS[s.sitting]?.acceptedOverrides||{}).map(id=>{const q=byId.get(id),note=appealNote(q,s.sitting);return note?'<p>Q'+q.examNumber+' · '+esc(note)+'</p>':'';}).join('');}
    function practiceIds(s){const list=questions(s,all);return s.ids.filter((id,i)=>s.flags.includes(id)||(scored(list[i],s.sitting)&&!scoreAccepted(list[i],s.sitting).includes(s.answers[id])));}
    function summaryURL(q,target){
      const chapter=String(q.chapter||target.chapter||'');
      if(/^\d+$/.test(chapter))return '?chapter='+chapter+'s&examBack=1&studyQ='+encodeURIComponent(q.id)+(target.page?'&studyP='+target.page:'')+'#study-target';
      if(/^ima-harrison-/.test(chapter))return '?chapter=articles&examBack=1&lawCard='+encodeURIComponent(chapter)+'#law-card-'+encodeURIComponent(chapter);
      if(target.href&&/[?&]chapter=(laws?|articles)\b/.test(target.href))return target.href;
      if(chapter==='law')return '?chapter=laws&examBack=1';
      if(chapter==='articles'||q.suppliedArticle)return '?chapter=articles&examBack=1';
      return '';
    }
    function chapterResults(s){
       const groups=new Map(),titles=Object.fromEntries(tocChapters.map(c=>[c.chapter,c.title])),blank=blankSubmission(s);
      for(const [i,q] of questions(s,all).entries()){
        const counts=scored(q,s.sitting);
        const target=reviewTargetFor(q),key=String(q.chapter||target.chapter||'other');
        if(!groups.has(key))groups.set(key,{key,title:HazzardMCQ.chapterLabel(q,titles)||'Other questions',correct:0,skipped:0,total:0,rows:[]});
        const group=groups.get(key),answer=s.answers[s.ids[i]],right=counts&&scoreAccepted(q,s.sitting).includes(answer),skipped=answer===undefined;
        if(counts){group.total++;if(right)group.correct++;else if(skipped)group.skipped++;}
        group.rows.push({q,i,outcome:!counts?'Unscored':skipped?'Unanswered':right?'Correct':'Missed',href:summaryURL(q,target)});
      }
      const wrong=g=>g.total-g.correct-g.skipped;
      const scoreRate=g=>g.total?g.correct/g.total:Infinity;
      const rows=[...groups.values()].sort((a,b)=>scoreRate(a)-scoreRate(b)||wrong(b)-wrong(a)||b.skipped-a.skipped||a.title.localeCompare(b.title));
      const render=g=>{
        const entries=g.rows.map(({q,i,outcome,href})=>'<li data-result-id="'+q.id+'"><button type="button" data-result-slot="'+i+'">'+(outcome==='Correct'?'✓':outcome==='Missed'?'✕':'○')+' Q'+(i+1)+' · '+outcome+'</button>'+(href&&(outcome==='Missed'||outcome==='Unanswered')?'<a href="'+esc(href)+'">Read summary</a>':'')+'</li>').join('');
        const quick=/^\d+$/.test(g.key)||g.key==='law'?'?chapter='+g.key+'s&amp;focus=revision':g.key==='articles'?'?chapter=articles':'';
         return '<details class="sim-result-chapter" data-chapter="'+esc(g.key)+'" data-correct="'+g.correct+'" data-total="'+g.total+'" data-missed="'+wrong(g)+'" data-skipped="'+g.skipped+'"><summary><span>'+esc(g.title)+'</span><span>'+(blank?g.rows.length+' unanswered':g.total?g.correct+' / '+g.total:'Not scored')+'</span>'+(!blank&&g.total?'<progress max="'+g.total+'" value="'+g.correct+'" aria-label="Correct answers"></progress>':'')+'</summary>'+(quick?'<a href="'+quick+'">Quick revision</a>':'')+'<ul>'+entries+'</ul></details>';
      };
      const first=rows.filter(group=>group.total).slice(0,5),rest=rows.slice(first.length);
       return '<section class="sim-result-breakdown"><h2>'+(blank?'Questions by chapter':'Score by chapter')+'</h2>'+first.map(render).join('')+
        (rest.length?'<details class="sim-all-chapters"><summary>Show all ('+rows.length+')</summary>'+rest.map(render).join('')+'</details>':'')+'</section>';
    }
    function scoreHeading(r,session){
      const status=resultLabel(r,session);
      return '<h1 class="practice-sr-title">Past exam result</h1><h2>'+esc(label(r.sitting))+'</h2><p class="mcq-score-value">'+status+'</p>'+
        (blankSubmission(session)?'':'<p>'+Math.round(r.correct/r.total*100)+'% of scored questions correct</p>');
    }
    function resultHTML(v){
      ensureRefs();
      const r=v.history[v.session.id],practice=practiceIds(v.session),unscored=v.session.ids.length-r.total;
      const allAccepted=unscored&&questions(v.session,all).filter(q=>!scored(q,r.sitting)).every(q=>q.o.every((_,i)=>scoreAccepted(q,r.sitting).includes(i)));
      return '<section class="practice-result">'+scoreHeading(r,v.session)+(unscored?'<p>'+unscored+' '+(unscored===1?'question':'questions')+' not scored'+(allAccepted?' (all answers accepted after appeal)':'')+'.</p>':'')+'<p class="meta">Time used: '+elapsed(r.timeMs)+(r.automatic?' · Time expired; automatically submitted':'')+'</p>'+
        (appealHTML(v.session)?'<p class="meta">The exam score follows the Basic-track appeal key. Review scheduling follows the question bank key.</p>':'')+
        '<div class="practice-result-actions"><button class="primary" data-sim="review">'+(blankSubmission(v.session)?'Review questions':'Review answers')+' ('+v.session.ids.length+')</button><button data-sim="practice-missed" '+(!practice.length?'disabled':'')+'>Practice missed, unanswered or flagged ('+practice.length+')</button><button data-sim="setup">Choose another exam</button></div></section>'+chapterResults(v.session)+appealHTML(v.session)+historyHTML(v);
    }
    function render(){
      notes.flush();
      host.classList.remove('question-run');
      if(lifetime.signal.aborted)return;
      if(!loaded)return;
      window.HazzardAnswerHighlights?.attach(null);
      try{
        const v=read(),archived=linkedResult&&linkedResult!==v.session?.id?v.history[linkedResult]:null;
        const s=archived?null:v.session;let html='';
        const wasTimed=host.hasAttribute('data-timed-exam');
        if(s?.status==='running'&&s.pausedAt&&!setup){
          const elapsed=Math.max(0,Date.now()-s.pausedAt);
          s.startedAt+=elapsed;s.deadline+=elapsed;delete s.pausedAt;s.at=v.at=Math.max(Date.now(),v.at+1);write(v);
        }
        displayedCrossouts=s?.crossed||{};
        if(s?.status==='running'&&!setup)host.dataset.timedExam=location.href;
        else delete host.dataset.timedExam;
        const isTimed=host.hasAttribute('data-timed-exam');
        if(controller.active)onHeader?.(archived||s?.status==='submitted'&&!setup&&!reviewing?'Exam result':s&&!setup?label(s.sitting):'Past exams',!!s&&!setup&&(s.status!=='submitted'||reviewing));
        if(s&&!setup&&!readySittings.has(s.sitting)){
          host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page" role="status"><h1 class="practice-sr-title">Past exams</h1>'+(error||backgroundError?'<p role="alert">'+esc(error||backgroundError)+'</p>':'')+'Opening sitting…</div>';
          loadSitting(s.sitting,all).then(render).catch(e=>{if(!lifetime.signal.aborted)host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><p role="alert">'+esc(HazzardHealth.plain(e,'This sitting could not be opened. Reload the reader and try again.'))+'</p><button data-sim="load">Try again</button></div>';});
          return;
        }
        if(archived)html='<section class="practice-result">'+scoreHeading(archived)+'<p class="meta">'+esc(date(archived.at))+'</p></section>';
        else if(!s||setup)html=setupHTML(v);
        else if(s.status==='submitting')html='<h1>Saving submission…</h1><p>Your submitted answers are locked. Retrying the answer and review saves.</p><button data-sim="retry">Retry save</button>';
        else if(s.status==='submitted'&&!reviewing)html=resultHTML(v);
        else{
          if(s.status==='submitted'&&reviewing)ensureRefs();
          const list=questions(s,all),q=list[s.position],id=s.ids[s.position],choice=s.answers[id],done=s.status==='submitted',feedback=done,isScored=scored(q,s.sitting),accepted=scoreAccepted(q,s.sitting),note=appealNote(q,s.sitting),count=Object.keys(s.answers).length;
          const flaggedSet=new Set(s.flags),flaggedCount=s.ids.filter(qid=>flaggedSet.has(qid)).length,unansweredCount=s.ids.filter(qid=>s.answers[qid]===undefined).length;
          const slots=s.ids.map((qid,i)=>{
            const answer=s.answers[qid],marked=flaggedSet.has(qid);
            const status=done&&!scored(list[i],s.sitting)?'unscored':answer===undefined?'unanswered':!done?'answered':scoreAccepted(list[i],s.sitting).includes(answer)?'correct':'wrong';
            return {i,status,marked,answered:answer!==undefined};
          });
          const wrongCount=done?slots.filter(slot=>slot.status==='wrong').length:0;
          const filters=[['all','All',s.ids.length],['flagged','Flagged',flaggedCount],['unanswered','Unanswered',unansweredCount]];
          if(done)filters.push(['wrong','Wrong',wrongCount]);
          const visibleSlots=slots.filter(slot=>gridFilter==='flagged'?slot.marked:gridFilter==='unanswered'?!slot.answered:gridFilter==='wrong'?slot.status==='wrong':true);
          const slotHTML=({i,status,marked})=>'<button type="button" data-slot="'+i+'" aria-current="'+(i===s.position?'step':'false')+'" aria-label="Question '+(i+1)+', '+(status==='unscored'?'not scored':status)+(marked?', flagged for review':'')+'" class="sim-'+status+'">'+(i+1)+(marked?HazzardIcon('flag'):'')+'</button>';
          const legend=(done?[['correct','Correct'],['wrong','Wrong'],['unanswered','Unanswered'],['unscored','Not scored']]:[['answered','Answered'],['unanswered','Unanswered']])
            .map(([state,text])=>'<span><i class="sim-'+state+'" aria-hidden="true"></i>'+text+'</span>').join('')+'<span>'+HazzardIcon('flag')+'Flagged</span>';
          const nextWrong=wrongCount?'<button type="button" data-sim="next-wrong">Next wrong</button>':'';
          html='<h1 class="practice-sr-title">'+(done?'Exam answers':'Past exams')+'</h1><div class="sim-exam-header"><div class="sim-bar"><span>Question '+(s.position+1)+' of '+s.ids.length+' · '+count+' answered</span>'+
            (done?'':'<span class="exam-countdown">Time left <strong data-sim-clock role="timer" aria-label="Time remaining"></strong></span>')+'</div><div class="sim-tools">'+
             (done?'<button type="button" data-sim="result">Back to results</button>':'')+(flaggedCount?'<button type="button" data-sim="next-flagged">Next flagged</button>':'')+nextWrong+'<button type="button" data-sim="grid" aria-expanded="'+gridOpen+'"'+(gridOpen?' aria-controls="sim-question-list"':'')+'>Question list</button>'+
             (done?'':'<button type="button" data-sim="submit">Finish exam</button><button type="button" data-sim="flag" aria-label="'+(flaggedSet.has(id)?'Unmark question':'Mark question')+'" aria-pressed="'+flaggedSet.has(id)+'">⚑</button><button type="button" data-sim="exit" aria-expanded="'+(exitAttempt===s.id)+'" hidden>Exit exam</button>')+'</div></div><p data-sim-warning role="alert" hidden></p>'+
            (gridOpen?'<section id="sim-question-list" class="sim-navigator" aria-labelledby="sim-nav-heading"><div class="sim-nav-header"><h2 id="sim-nav-heading" class="sim-nav-heading">Question list</h2><button type="button" data-sim="grid-close">Close</button></div><div class="sim-nav-filters choice-chips" role="group" aria-label="Filter question list">'+filters.map(([key,name,n])=>'<button type="button" data-sim-grid-filter="'+key+'" aria-pressed="'+(gridFilter===key)+'">'+name+' ('+n+')</button>').join('')+'</div><p class="sim-nav-legend">'+legend+'</p>'+(visibleSlots.length?'<div class="sim-grid">'+visibleSlots.map(slotHTML).join('')+'</div>':'<p class="meta">No questions match this filter.</p>')+'</section>':'')+
            '<div class="mcq-question" data-bank-id="'+q.id+'">'+(feedback?'<p class="meta">'+(isScored?'Scored question':'Not scored')+(q.label?' · '+esc(HazzardMCQ.sourceTitle(q.label)):'')+'</p>':'')+
            '<div class="mcq-stem mcq-mixed" dir="'+HazzardMCQ.questionScript(q).dir+'" lang="'+HazzardMCQ.questionScript(q).lang+'">'+HazzardMCQ.stemHTML(q)+'</div>'+(q.images||[]).map((url,i)=>HazzardMCQ.questionImageHTML(url,i)).join('')+
            '<div class="mcq-options" dir="'+HazzardMCQ.questionScript(q).dir+'" lang="'+HazzardMCQ.questionScript(q).lang+'" role="group" aria-label="Answer options">'+q.o.map((option,i)=>{const crossed=!!displayedCrossouts[q.id]?.[i],letter=HazzardMCQ.questionScript(q).letters[i];return '<div class="mcq-option-row'+(crossed?' is-crossed':'')+'">'+'<button type="button" data-choice="'+i+'" class="mcq-option '+(choice===i?'selected ':'')+(feedback&&accepted.includes(i)?'correct ':feedback&&choice===i?'wrong':'')+'" aria-pressed="'+(choice===i)+'" aria-describedby="sim-option-note-'+q.id+'-'+i+'" '+(done?'disabled':'')+'><span class="mcq-letter" aria-hidden="true">'+HazzardMCQ.questionScript(q).letters[i]+'</span><span class="mcq-option-note" id="sim-option-note-'+q.id+'-'+i+'" hidden>Option '+letter+(crossed?', crossed out':'')+(feedback&&accepted.includes(i)?(choice===i?', your choice, the answer':', the answer'):feedback&&choice===i?', your choice, wrong':'')+'</span><span class="mcq-mixed" dir="auto" lang="'+HazzardMCQ.questionScript({q:option}).lang+'">'+HazzardMCQ.rich(option)+'</span></button>'+'<button type="button" class="mcq-cross" title="Cross out or restore this option" data-cross="'+i+'" aria-pressed="'+crossed+'" aria-label="'+(crossed?'Restore option ':'Cross out option ')+letter+'" '+(done?'hidden':'')+'><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8"/><path d="M6.4 17.6 17.6 6.4"/></svg></button></div>';}).join('')+'</div>'+
            (done?'<div class="mcq-confidence">'+HazzardMCQ.revisionButtons(q)+'</div>'+HazzardMCQ.revisionStatus():'')+(feedback?'<p class="mcq-result">'+(!isScored?'Not scored':choice===undefined?'Unanswered':'You chose '+HazzardMCQ.questionScript(q).letters[choice])+' · Correct answer: '+accepted.map(i=>HazzardMCQ.questionScript(q).letters[i]).join(', ')+'</p>'+(note?'<p class="mcq-source-note" role="note">'+esc(note)+'</p>':'')+'<section class="mcq-explanation" dir="auto" lang="'+HazzardMCQ.questionScript({q:q.explanation}).lang+'"><div class="mcq-mixed" dir="auto">'+HazzardMCQ.explanationHTML(q,q.o.map((_,i)=>i))+'</div>'+HazzardMCQ.explanationReviewHTML(q)+'</section><p class="mcq-source" dir="auto">'+esc(HazzardMCQ.sourceTitle(q.ref||''))+'</p>':'')+(done?notes.html(q):'')+
             '<div class="sim-actions"><button type="button" data-sim="prev" '+(s.position===0?'disabled':'')+'>Prev</button><button type="button" data-sim="next" '+(s.position===s.ids.length-1?'disabled':'')+'>Next</button></div>'+
            (exitAttempt===s.id&&!done?'<section class="sim-confirm sim-leave-confirm" aria-label="Exit simulation"><h2>Leave this exam?</h2><p>Save your answers, flags and remaining time.</p><div class="sim-leave-actions"><button type="button" class="primary" data-sim="cancel">Continue exam</button><button type="button" data-sim="keep-exit">Pause and leave</button><button type="button" data-sim="discard-exit">Discard this attempt</button></div></section>':'')+
            (confirmSubmit&&!done?'<dialog class="sim-confirm sim-submit-sheet" aria-labelledby="sim-submit-title"><h2 id="sim-submit-title">Submit exam?</h2><p>'+unansweredCount+' unanswered, '+flaggedCount+' flagged. Answers will be locked.</p><div class="sim-leave-actions"><button type="button" class="primary" data-sim="confirm">Submit exam</button><button type="button" data-sim="cancel" autofocus>Continue exam</button></div></dialog>':'')+'</div>';
        }
        host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page sim-page">'+(error||backgroundError?'<p role="alert">'+esc(error||backgroundError)+'</p>':'')+html+'</div>';
        if(wasTimed!==isTimed)requestAnimationFrame(()=>dispatchEvent(new Event('resize')));
        for(const img of host.querySelectorAll('img'))img.onerror=()=>{img.replaceWith(Object.assign(document.createElement('p'),{textContent:'Question image unavailable. Reconnect to download it.'}));};
        if(s?.status==='submitted'&&host.querySelector('.mcq-explanation')){const q=questions(s,all)[s.position];linkifyReviewReferences(q);HazzardMCQ.answerOverview(host.querySelector('.mcq-explanation'),q,q.o.map((_,i)=>i),scoreAccepted(q,s.sitting));HazzardMCQ.summaryPassage(host.querySelector('.mcq-explanation'),summaryURL(q,reviewTargetFor(q)));window.HazzardAnswerHighlights?.attach(host.querySelector('.mcq-explanation'),q,q.o.map((_,i)=>i));}
        if(host.querySelector('.mcq-question'))window.HazzardTables?.question(host,questions(s,all)[s.position]);
        HazzardMCQ.dockActions(host);
        const confirm=host.querySelector('.sim-submit-sheet');
        if(confirm){
          confirm.addEventListener('cancel',event=>{event.preventDefault();confirm.querySelector('[data-sim=cancel]').click();});
          confirm.showModal();
        }
        tick();requestAnimationFrame(remember);
      }catch(e){HazzardHealth.error('simulation render',e);host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><p role="alert">'+esc(HazzardHealth.plain(e,'The exam simulation could not be shown. Reload the reader and try again.'))+'</p></div>';}
    }
    function tick(){
      if(!controller.active)return;
      try{const s=read().session;if(s?.status!=='running')return;const left=Math.max(0,s.deadline-Date.now()),clock=host.querySelector('[data-sim-clock]'),warning=host.querySelector('[data-sim-warning]');if(clock)clock.textContent=elapsed(left);if(warning){warning.hidden=left>300000;warning.textContent=left?'5 minutes or less remaining. The exam will submit automatically.':'Time expired. Submitting…';}}catch{}
    }
    // Re-read before each edit so a stale tab cannot unlock a submitted attempt.
    function edit(change,allowSubmitted=false){const v=read(),s=v.session;if(!s)return;if(s.status==='running'&&Date.now()>=s.deadline){check();return;}if(s.status!=='running'&&!(allowSubmitted&&s.status==='submitted'))return;change(s);s.at=Math.max(Date.now(),s.at+1);v.at=s.at;write(v);}
    listen(window,'hazzard-bad-change',()=>{if(loaded)render();});
    listen(window,'hazzard-saved-change',()=>{if(loaded){const y=host.scrollTop;render();host.scrollTop=y;}});
    listen(host,'change',e=>{
      if(e.target.name==='duration'&&e.target.validity.valid)duration=e.target.value;
    });
    listen(host,'submit',async e=>{
       if(!e.target.matches('[data-sim-start]'))return;e.preventDefault();if(busy)return;busy=true;
       exitAttempt=null;confirmSubmit=false;delete host.dataset.exitTo;
       try{const data=new FormData(e.target),minutes=Number(data.get('duration')==='custom'?data.get('custom'):data.get('duration')),sitting=e.submitter?.value||data.get('sitting');if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw Error('Choose 1–1440 whole minutes.');await loadSitting(sitting,all);const ids=basicIds(sitting),list=ids?questions({sitting,ids},all):all.filter(q=>q.kind==='past'&&q.t===sitting).sort((a,b)=>a.examNumber-b.examNumber);if(list.length!==sittingSize(sitting)||list.some((q,i)=>q.examNumber!==i+1))throw Error('This sitting does not have all '+sittingSize(sitting)+' official slots.');const v=read();if(v.session&&v.session.status!=='submitted')throw Error('Resume and submit your current simulation first.');
         // v594 and earlier kept the only answered count in the active attempt.
         if(v.session)v.history[v.session.id].answered??=Object.keys(v.session.answers).length;
          const now=Date.now();v.session={id:crypto.randomUUID(),sitting,status:'running',startedAt:now,deadline:now+minutes*60000,ids:list.map(q=>q.id),answers:{},flags:[],position:0,at:now,commit:null};v.at=now;write(v);
          history.replaceState({...history.state,hazzardSittingSetup:null},'');selectedSitting='';
          setup=reviewing=gridOpen=false;gridFilter='all';resultPlace=null;error='';host.scrollTop=0;}catch(e){error=HazzardHealth.plain(e,'The exam could not start. Try again.');}finally{busy=false;render();}
    });
    listen(host,'click',async e=>{
      const b=e.target.closest('button');if(!b||b.disabled||busy)return;const action=b.dataset.sim,y=host.scrollTop;
       if(b.dataset.examSitting){
         selectedSitting=b.dataset.examSitting;error='';
         HazzardRouter.commitUI(location.href,{...history.state,hazzardSittingSetup:selectedSitting},false);
         render();host.scrollTop=0;host.querySelector('.exam-start-card [type=submit]')?.focus({preventScroll:true});return;
       }
      if(b.dataset.pastScore){const result=host.querySelector('[data-score-for="'+b.dataset.pastScore+'"]');result.hidden=!result.hidden;return;}
      if(b.dataset.simTrack){const sitting=sittings().find(s=>s.sitting.endsWith('-'+b.dataset.simTrack));if(sitting){selectedSitting=sitting.sitting;render();}return;}
      if(b.dataset.cross!==undefined){
        const row=b.closest('.mcq-option-row'),question=b.closest('.mcq-question');if(!row||!question||b.hidden||row.querySelector('[data-choice]')?.disabled)return;
        HazzardMCQ.crossHint(host);
        try{
          const value=read(),attempt=value.session,id=question.dataset.bankId,index=Number(b.dataset.cross);
          if(attempt?.status!=='running'||attempt.ids[attempt.position]!==id)return;
          attempt.crossed||={};
          const options=attempt.crossed[id]||={};
          const crossed=options[index]=!options[index];
          attempt.at=value.at=Math.max(Date.now(),value.at+1);write(value);
          row.classList.toggle('is-crossed',crossed);b.setAttribute('aria-pressed',String(crossed));
          const letter=row.querySelector('.mcq-letter').textContent;
          row.querySelector('.mcq-option-note').textContent='Option '+letter+(crossed?', crossed out':'');
          b.setAttribute('aria-label',(crossed?'Restore option ':'Cross out option ')+letter);
        }catch(e){error=HazzardHealth.plain(e,'Crossed-out option could not be saved.');render();}
        return;
      }
       if(b.dataset.simGridFilter){gridFilter=b.dataset.simGridFilter;render();host.scrollTop=y;host.querySelector('[data-sim-grid-filter="'+gridFilter+'"]')?.focus({preventScroll:true});scrollGridToCurrent();return;}
      if(b.hasAttribute('data-result-slot')){
        enterReview(Number(b.dataset.resultSlot));render();host.scrollTop=0;return;
      }
      if(!action&&b.dataset.choice===undefined&&b.dataset.slot===undefined&&b.dataset.image===undefined)return;
      try{
        error='';if(['result','review','setup','resume'].includes(action))history.replaceState({...history.state,hazzardSimulationSearch:false},'');if(action==='load'){await load();return;}
        if(b.dataset.image!==undefined){openImage(b.querySelector('img'));return;}
        if(action==='confirm'||action==='retry'){busy=true;await submit();confirmSubmit=false;reviewing=gridOpen=false;gridFilter='all';}
        else if(action==='setup'){if(linkedResult){HazzardRouter.go('?chapter=mock&simulation=1');return;}setup=true;selectedSitting='';}
        else if(action==='resume'){setup=false;reviewing=false;await check();}
        else if(action==='practice-missed'){const ids=practiceIds(read().session);if(ids.length)HazzardRouter.go(HazzardMCQ.sessionURL(ids)+'&retry=1&from=past-exam');return;}
        else if(action==='review'){enterReview(0);}
        else if(action==='result'){
          const current=history.state?.hazzardTrail,origin=resultPlace?.entry;
          if(history.state?.hazzardExamReview===read().session?.id&&origin&&current?.sessionId===origin.sessionId&&current.index>origin.index){
            history.go(origin.index-current.index);return;
          }
          HazzardRouter.commitUI(location.href,{...history.state,hazzardExamReview:null},true);
          reviewing=false;
        }
        else if(action==='next-wrong'){
          const s=read().session,list=questions(s,all);
          for(let step=1;step<=list.length;step++){
            const i=(s.position+step)%list.length,answer=s.answers[s.ids[i]];
            if(answer!==undefined&&scored(list[i],s.sitting)&&!scoreAccepted(list[i],s.sitting).includes(answer)){
              edit(v=>{v.position=i;},true);gridOpen=false;break;
            }
          }
        }
         else if(action==='grid-close'||(action==='grid'&&gridOpen)){closeGrid();return;}
         else if(action==='grid')gridOpen=true;
        else if(action==='next-flagged'){const idx=nextFlaggedIndex(read().session);if(idx>=0){edit(s=>{s.position=idx;},true);gridOpen=false;}}
        else if(action==='submit'){confirmSubmit=true;exitAttempt=null;}
        else if(action==='exit'){const id=read().session?.id;exitAttempt=exitAttempt===id?null:id;confirmSubmit=false;}
        else if(action==='keep-exit'||action==='discard-exit'){
          const value=read(),attempt=value.session;
          if(!attempt||attempt.id!==exitAttempt||attempt.status!=='running'){exitAttempt=null;render();return;}
          busy=true;
          if(action==='discard-exit'){
            value.at=Math.max(Date.now(),value.at+1,attempt.at+1);
            value.session=null;
            write(value);
          }
          if(action==='keep-exit'){
            if(Date.now()>=attempt.deadline){await check();busy=false;render();return;}
            attempt.pausedAt=Date.now();attempt.at=value.at=Math.max(attempt.pausedAt,value.at+1);write(value);
          }
          remember();
          delete host.dataset.timedExam;
          HazzardRouter.go(host.dataset.exitTo||'?practice=1');return;
        }
        else if(action==='cancel'){confirmSubmit=false;exitAttempt=null;}
        else if(action==='flag')edit(s=>{const id=s.ids[s.position];s.flags=s.flags.includes(id)?s.flags.filter(x=>x!==id):[...s.flags,id];});
        else if(b.dataset.choice!==undefined)edit(s=>{s.answers[s.ids[s.position]]=Number(b.dataset.choice);});
        else if(b.dataset.slot!==undefined){edit(s=>{s.position=Number(b.dataset.slot);},true);gridOpen=false;}
        else if(action==='next'||action==='prev'){edit(s=>{s.position=Math.max(0,Math.min(s.ids.length-1,s.position+(action==='next'?1:-1)));},true);gridOpen=false;}
         render();host.scrollTop=b.dataset.choice!==undefined||['flag','grid','submit','cancel'].includes(action)?y:0;
         if(action==='result')restoreResults();
         if(action==='grid'&&gridOpen){host.querySelector('[data-sim="grid-close"]')?.focus();scrollGridToCurrent();}
         if(b.dataset.slot!==undefined){
           const stem=host.querySelector('.mcq-stem');
           if(stem){stem.tabIndex=-1;stem.focus({preventScroll:true});}
         }
         if(action==='exit'){
          host.querySelector('.sim-confirm')?.scrollIntoView({block:'center'});
          host.querySelector('.sim-confirm button')?.focus({preventScroll:true});
         }
         if(action==='cancel')host.querySelector('[data-sim=submit]')?.focus({preventScroll:true});
        if(action==='cancel')host.querySelector('[data-sim="submit"]')?.focus({preventScroll:true});
      }catch(e){error=HazzardHealth.plain(e,'That did not work. Try again.');render();}finally{busy=false;}
    });
    listen(document,'keydown',e=>{
       if(!controller.active||e.defaultPrevented||host.hidden||!host.getClientRects().length||busy||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||document.querySelector('dialog[open]'))return;
       if(e.key==='Escape'&&(confirmSubmit||exitAttempt||gridOpen)){
         e.preventDefault();
         if(gridOpen){closeGrid();return;}
         confirmSubmit=false;exitAttempt=null;render();return;
      }
      if(confirmSubmit||exitAttempt||gridOpen||!host.querySelector('.mcq-options'))return;
      const index='12345'.indexOf(e.key),letter='\u05d0\u05d1\u05d2\u05d3\u05d4'.indexOf(e.key),choiceIdx=Math.max(index,letter);
      const arrow=!e.target.closest?.('.mcq-lab-scroll,.table-scroll');
      const action=e.key.toLowerCase()==='f'?'flag':e.key.toLowerCase()==='n'||(arrow&&e.key==='ArrowRight')||(e.key==='Enter'&&!e.target.closest?.('a,button:enabled,summary'))?'next':e.key.toLowerCase()==='p'||(arrow&&e.key==='ArrowLeft')?'prev':null;
      const button=choiceIdx>=0?host.querySelectorAll('.mcq-options [data-choice]')[choiceIdx]:action?host.querySelector('[data-sim="'+action+'"]'):null;
      if(button&&!button.disabled&&button.getClientRects().length){e.preventDefault();button.click();}
    });
    const clock=setInterval(tick,1000);
    listen(window,'hazzard-simulation-change',()=>{if(loaded&&!busy){const y=host.scrollTop;render();host.scrollTop=y;}});
    listen(window,'hazzard-simulation-error',()=>{if(loaded)render();});
    listen(window,'storage',e=>{if(loaded&&(e.key===KEY||e.key===HazzardMCQ.KEY||e.key===null))render();});
    return controller;
  }
   return {KEY,valid,read,merge,scored,submit,startClock,mount,basicSittings:()=>Object.keys(BASIC_SITTINGS),sittingIds:s=>basicIds(s)?.slice()||null};
})();
